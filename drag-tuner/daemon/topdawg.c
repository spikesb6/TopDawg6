/* topdawg - run the tuner on a Linux computer and serve the dashboard.
 *
 *   topdawg --sim slick                    demo car, no hardware
 *   topdawg --can can0 --monitor           in-car display for the control box
 *   topdawg --can can0 --map ecu.map       bench: run the core on this computer
 *   topdawg --replay log.txt --map ecu.map play a candump -L log back
 */
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/can.h>
#include <linux/can/raw.h>
#include <net/if.h>
#include <poll.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>
#include "td_bridge.h"

#define CLIENTS 16
typedef struct { int fd; bool live; uint32_t seq; int len; char in[8192]; } client_t;

static td_t T;
static sim_t S;
static td_canmap_t MAP[128];
static int map_rows, scene = -1, car = SIM_TURBO, can_fd = -1;
static bool monitor, stop_now, once, open_net;
static const char *web = "dist/index.html", *pin;
static FILE *replay, *record;
static double replay_next, replay_first = -1;
static td_frame_t replay_frame;
static client_t cl[CLIENTS];
static uint32_t sent_seq;
/* Tune pulled from the control box, so the display edits what is really in it. */
static bool ack_seen;

static void die(const char *what, const char *detail) { fprintf(stderr, "topdawg: %s%s%s\n", what, detail ? ": " : "", detail ? detail : ""); exit(1); }
static void on_signal(int s) { (void)s; stop_now = true; }
static uint32_t now_ms(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (uint32_t)(t.tv_sec * 1000 + t.tv_nsec / 1000000); }

static char *slurp(const char *path, size_t *n) {
  FILE *f = fopen(path, "rb");
  if (!f) return NULL;
  size_t cap = 1 << 16, len = 0, got;
  char *b = malloc(cap + 1);
  while (b && (got = fread(b + len, 1, cap - len, f)) > 0) {
    len += got;
    if (len == cap) b = realloc(b, (cap *= 2) + 1);
  }
  fclose(f);
  if (b) b[len] = 0;
  if (n) *n = len;
  return b;
}

/* ---- CAN ---- */
static int can_open(const char *name) {
  int fd = socket(PF_CAN, SOCK_RAW | SOCK_NONBLOCK, CAN_RAW);
  struct ifreq r = {0};
  if (fd < 0) die("this computer has no CAN support", strerror(errno));
  snprintf(r.ifr_name, sizeof r.ifr_name, "%s", name);
  if (ioctl(fd, SIOCGIFINDEX, &r) < 0) die("CAN interface not found", name);
  struct sockaddr_can a = {.can_family = AF_CAN, .can_ifindex = r.ifr_ifindex};
  if (bind(fd, (struct sockaddr *)&a, sizeof a) < 0) die("could not open CAN interface", strerror(errno));
  return fd;
}
static void can_send(const td_frame_t *f, uint32_t ms) {
  if (record) {
    fprintf(record, "(%u.%03u000) can0 %03X#", ms / 1000, ms % 1000, f->id);
    for (int i = 0; i < f->len; i++) fprintf(record, "%02X", f->data[i]);
    fputc('\n', record);
  }
  if (can_fd < 0) return;
  struct can_frame c = {.can_id = f->id, .can_dlc = f->len};
  memcpy(c.data, f->data, 8);
  if (write(can_fd, &c, sizeof c) < 0 && errno != ENOBUFS && errno != EAGAIN) perror("topdawg: CAN send");
}
static void can_receive(const td_frame_t *f, uint32_t ms) {
  if (!monitor) { td_can_input(&T, MAP, map_rows, f, ms); return; }
  if (f->id == TD_CAN_ACK && f->len == 8) {
    /* Take the box's word for the value, never our own. */
    union { uint32_t u; float f; } v = {(uint32_t)f->data[4] << 24 | (uint32_t)f->data[5] << 16 | (uint32_t)f->data[6] << 8 | f->data[7]};
    int c = f->data[0], id = f->data[1];
    if (c == 0xFF && id < TD_P_COUNT) T.tune.param[id] = v.f;
    else if (c < TD_C_COUNT && id < TD_PTS) T.tune.curve[c][id] = v.f;
    ack_seen = true;
  } else td_can_mirror(&T, f, ms);
}
/* candump -L line: (seconds) interface ID#DATA */
static bool replay_read(void) {
  char line[256], data[64];
  while (fgets(line, sizeof line, replay)) {
    double at; unsigned id;
    if (sscanf(line, " (%lf) %*s %x#%63[0-9A-Fa-f]", &at, &id, data) != 3) continue;
    size_t n = strlen(data) / 2;
    if (n > 8 || id > 0x7FF) continue;
    replay_frame = (td_frame_t){id, (uint8_t)n, {0}};
    for (size_t i = 0; i < n; i++) { unsigned b; sscanf(data + 2 * i, "%2x", &b); replay_frame.data[i] = (uint8_t)b; }
    if (replay_first < 0) replay_first = at;
    replay_next = at - replay_first;
    return true;
  }
  return false;
}

/* ---- web ---- */
static void drop(client_t *c) { close(c->fd); c->fd = -1; }
static bool push(client_t *c, const char *b, size_t n) {
  while (n) {
    ssize_t k = send(c->fd, b, n, MSG_NOSIGNAL);
    if (k < 0 && (errno == EAGAIN || errno == EINTR)) {
      struct pollfd p = {c->fd, POLLOUT, 0};
      if (c->live || poll(&p, 1, 200) <= 0) { drop(c); return false; }  /* a slow viewer never holds up the loop */
      continue;
    }
    if (k <= 0) { drop(c); return false; }
    b += k; n -= (size_t)k;
  }
  return true;
}
static void reply(client_t *c, const char *status, const char *type, const char *body, size_t n) {
  char h[256];
  int k = snprintf(h, sizeof h, "HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %zu\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n", status, type, n);
  if (push(c, h, (size_t)k) && push(c, body, n)) drop(c);
}
static void say(client_t *c, const char *status, const char *text) { reply(c, status, "text/plain; charset=utf-8", text, strlen(text)); }

static const char *header(const char *req, const char *name, char *out, size_t size) {
  size_t n = strlen(name);
  *out = 0;
  for (const char *p = strstr(req, "\r\n"); p && p[2] != '\r'; p = strstr(p + 2, "\r\n"))
    if (!strncasecmp(p + 2, name, n) && p[2 + n] == ':') {
      p += 3 + n;
      while (*p == ' ') p++;
      size_t k = strcspn(p, "\r\n");
      snprintf(out, size, "%.*s", (int)(k < size ? k : size - 1), p);
      return out;
    }
  return out;
}
/* A web page on another site can neither add our header nor use a name of its
 * own for this address, so only the dashboard itself can change the tune. */
static bool may_change(client_t *c) {
  char host[128], mark[64];
  header(c->in, "Host", host, sizeof host);
  bool numeric = host[0] && strspn(host, "0123456789.:[]abcdefABCDEF") == strlen(host) && strchr(host, '.');
  if (!numeric && strncmp(host, "localhost", 9)) { say(c, "403 Forbidden", "Open the dashboard by its number address."); return false; }
  header(c->in, "X-TopDawg", mark, sizeof mark);
  if (!mark[0]) { say(c, "403 Forbidden", "Changes must come from the dashboard."); return false; }
  if (open_net && !pin) { say(c, "403 Forbidden", "View only. Start topdawg with --pin to allow changes."); return false; }
  if (pin && strcmp(mark, pin)) { sleep(1); say(c, "401 Unauthorized", "Wrong PIN."); return false; }
  return true;
}
static void restart_sim(void) {
  td_tune_t n = T.tune;
  td_init(&T);
  td_set_tune(&T, &n);
  sim_init(&S, (sim_car_t)car, (sim_scene_t)scene);
  sent_seq = 0;
}
static void handle(client_t *c) {
  static char out[65536];
  char verb[8], path[64];
  if (sscanf(c->in, "%7s %63s", verb, path) != 2) { say(c, "400 Bad Request", "Bad request."); return; }
  bool get = !strcmp(verb, "GET"), post = !strcmp(verb, "POST");
  const char *body = strstr(c->in, "\r\n\r\n") + 4;
  if (get && (!strcmp(path, "/") || !strcmp(path, "/index.html"))) {
    size_t n; char *page = slurp(web, &n);
    if (!page) { say(c, "404 Not Found", "Dashboard file not found. Build it, or pass --web."); return; }
    reply(c, "200 OK", "text/html; charset=utf-8", page, n);
    free(page);
  } else if (get && !strcmp(path, "/meta")) { int n = tb_meta(out, sizeof out); reply(c, "200 OK", "application/json", out, (size_t)n); }
  else if (get && !strcmp(path, "/tune")) { int n = tb_tune_json(&T, out, sizeof out); reply(c, "200 OK", "application/json", out, (size_t)n); }
  else if (get && !strcmp(path, "/save")) { int n = tb_tune_save(&T.tune, out, sizeof out); reply(c, "200 OK", "text/plain; charset=utf-8", out, (size_t)n); }
  else if (get && !strcmp(path, "/live")) {
    const char *h = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\n\r\n";
    if (push(c, h, strlen(h))) { c->live = true; c->seq = 0; }
  } else if (post && !strcmp(path, "/set")) {
    int k, id; float v;
    if (!may_change(c)) return;
    if (sscanf(body, "%d %d %f", &k, &id, &v) != 3 || k < -1 || k > 254 || id < 0 || id > 255) { say(c, "400 Bad Request", "Bad value."); return; }
    if (td_locked(&T)) { say(c, "409 Conflict", "The car is armed. Disarm it to change the tune."); return; }
    if (monitor) {
      if (can_fd < 0) { say(c, "409 Conflict", "Replay is view only."); return; }
      td_frame_t f = td_can_make_set(k, id, v);
      can_send(&f, now_ms());
      say(c, "202 Accepted", "Sent to the control box.");
    } else if (k < 0 ? td_set_param(&T, id, v) : td_set_curve(&T, k, id, v)) say(c, "200 OK", "Saved.");
    else say(c, "409 Conflict", "Refused. Curve times must rise from left to right.");
  } else if (post && !strcmp(path, "/load")) {
    td_tune_t n;
    if (!may_change(c)) return;
    if (monitor) { say(c, "409 Conflict", "Load tunes on the control box."); return; }
    int bad = tb_tune_load(body, &n);
    if (bad) { snprintf(out, sizeof out, "Problem on line %d.", bad); say(c, "400 Bad Request", out); }
    else if (!td_set_tune(&T, &n)) say(c, "409 Conflict", "The car is armed. Disarm it to change the tune.");
    else say(c, "200 OK", "Loaded.");
  } else if (post && !strcmp(path, "/restart")) {
    if (!may_change(c)) return;
    int sc;
    if (scene < 0) { say(c, "409 Conflict", "Only the demo car can be restarted."); return; }
    if (sscanf(body, "%d", &sc) == 1 && sc >= 0 && sc < SIM_COUNT) scene = sc;
    restart_sim();
    say(c, "200 OK", "Started.");
  } else say(c, "404 Not Found", "Not found.");
}
static void client_read(client_t *c) {
  ssize_t k = recv(c->fd, c->in + c->len, sizeof c->in - 1 - (size_t)c->len, 0);
  if (k < 0 && (errno == EAGAIN || errno == EINTR)) return;
  if (k <= 0) { drop(c); return; }
  if (c->live) return;
  c->len += (int)k;
  c->in[c->len] = 0;
  char *end = strstr(c->in, "\r\n\r\n"), n[16];
  long want = end ? atol(header(c->in, "Content-Length", n, sizeof n)) : 0;
  if (want < 0 || (end && (end + 4 - c->in) + want > (long)sizeof c->in - 1) || (!end && c->len == (int)sizeof c->in - 1)) { say(c, "413 Content Too Large", "Too large."); return; }
  if (end && c->len >= (end + 4 - c->in) + want) handle(c);
}
static int web_open(const char *addr, int port) {
  int fd = socket(AF_INET, SOCK_STREAM | SOCK_NONBLOCK, 0), on = 1;
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons((uint16_t)port)};
  if (inet_pton(AF_INET, addr, &a.sin_addr) != 1) die("not an address", addr);
  open_net = (ntohl(a.sin_addr.s_addr) >> 24) != 127;
  setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &on, sizeof on);
  if (bind(fd, (struct sockaddr *)&a, sizeof a) < 0 || listen(fd, 8) < 0) die("could not open the web port", strerror(errno));
  return fd;
}

static const char *arg(int *i, int n, char **v) { if (++*i >= n) die("missing value after", v[*i - 1]); return v[*i]; }

int main(int argc, char **argv) {
  static const char *const SCENES[] = {"good", "slick", "lean", "pump", "o2", "oil"}, *const CARS[] = {"turbo", "nitrous", "na"};
  const char *addr = "127.0.0.1", *can_name = NULL, *tune_path = NULL, *map_path = NULL, *replay_path = NULL, *record_path = NULL;
  int port = 8080;
  for (int i = 1; i < argc; i++) {
    const char *a = argv[i];
    if (!strcmp(a, "--sim")) { const char *s = arg(&i, argc, argv); for (int k = 0; k < SIM_COUNT; k++) if (!strcmp(s, SCENES[k])) scene = k; if (scene < 0) die("no such demo", s); }
    else if (!strcmp(a, "--car")) { const char *s = arg(&i, argc, argv); car = -1; for (int k = 0; k < SIM_CARS; k++) if (!strcmp(s, CARS[k])) car = k; if (car < 0) die("no such car", s); }
    else if (!strcmp(a, "--can")) can_name = arg(&i, argc, argv);
    else if (!strcmp(a, "--replay")) replay_path = arg(&i, argc, argv);
    else if (!strcmp(a, "--record")) record_path = arg(&i, argc, argv);
    else if (!strcmp(a, "--map")) map_path = arg(&i, argc, argv);
    else if (!strcmp(a, "--tune")) tune_path = arg(&i, argc, argv);
    else if (!strcmp(a, "--web")) web = arg(&i, argc, argv);
    else if (!strcmp(a, "--port")) port = atoi(arg(&i, argc, argv));
    else if (!strcmp(a, "--bind")) addr = arg(&i, argc, argv);
    else if (!strcmp(a, "--pin")) pin = arg(&i, argc, argv);
    else if (!strcmp(a, "--monitor")) monitor = true;
    else if (!strcmp(a, "--once")) once = true;  /* finish after one demo run or replay, print the result */
    else die("unknown option", a);
  }
  if ((scene >= 0) + (can_name != NULL) + (replay_path != NULL) != 1) die("choose one of --sim, --can or --replay", NULL);
  if (!monitor && scene < 0 && !map_path) die("reading an ECU needs --map (or use --monitor for the control box)", NULL);
  td_init(&T);
  if (scene >= 0) { td_tune_t n; sim_tune(&n, (sim_car_t)car); td_set_tune(&T, &n); restart_sim(); }
  if (tune_path) {
    char *s = slurp(tune_path, NULL); td_tune_t n;
    if (!s) die("cannot read", tune_path);
    int bad = tb_tune_load(s, &n);
    if (bad) { fprintf(stderr, "topdawg: %s: problem on line %d\n", tune_path, bad); return 1; }
    td_set_tune(&T, &n); free(s);
  }
  if (map_path) {
    char *s = slurp(map_path, NULL);
    if (!s) die("cannot read", map_path);
    int bad = tb_map_load(s, MAP, 128, &map_rows);
    if (bad) { fprintf(stderr, "topdawg: %s: problem on line %d\n", map_path, bad); return 1; }
    free(s);
  }
  if (can_name) can_fd = can_open(can_name);
  if (replay_path && (!(replay = fopen(replay_path, "r")) || !replay_read())) die("no CAN frames in", replay_path);
  if (record_path && !(record = fopen(record_path, "w"))) die("cannot write", record_path);
  signal(SIGINT, on_signal); signal(SIGTERM, on_signal);
  for (int i = 0; i < CLIENTS; i++) cl[i].fd = -1;
  int srv = once ? -1 : web_open(addr, port);
  if (!once) fprintf(stderr, "topdawg: dashboard at http://%s:%d/\n", addr, port);

  uint32_t begin = now_ms(), tick = 0, last_ask = 0;
  int ask = 0;
  bool replay_over = false;
  while (!stop_now) {
    struct pollfd p[CLIENTS + 2]; int who[CLIENTS + 2], n = 0;
    if (srv >= 0) { p[n] = (struct pollfd){srv, POLLIN, 0}; who[n++] = -1; }
    if (can_fd >= 0) { p[n] = (struct pollfd){can_fd, POLLIN, 0}; who[n++] = -2; }
    for (int i = 0; i < CLIENTS; i++) if (cl[i].fd >= 0) { p[n] = (struct pollfd){cl[i].fd, POLLIN, 0}; who[n++] = i; }
    if (!once) {
      int wait = (int)(begin + tick + 5 - now_ms());
      poll(p, (nfds_t)n, wait < 0 ? 0 : wait);
      for (int i = 0; i < n; i++) {
        if (!p[i].revents) continue;
        if (who[i] == -1) {
          int fd = accept4(srv, NULL, NULL, SOCK_NONBLOCK), k = 0;
          while (k < CLIENTS && cl[k].fd >= 0) k++;
          if (fd >= 0 && k == CLIENTS) close(fd);
          else if (fd >= 0) cl[k] = (client_t){.fd = fd};
        } else if (who[i] == -2) {
          struct can_frame c;
          while (read(can_fd, &c, sizeof c) == sizeof c) {
            if (c.can_id & (CAN_EFF_FLAG | CAN_RTR_FLAG | CAN_ERR_FLAG)) continue;
            td_frame_t f = {c.can_id, c.can_dlc > 8 ? 8 : c.can_dlc, {0}};
            memcpy(f.data, c.data, 8);
            can_receive(&f, now_ms() - begin);
          }
        } else if (cl[who[i]].fd >= 0) client_read(&cl[who[i]]);
      }
      uint32_t now = now_ms() - begin;
      if (now < tick + 5) continue;
      if (now > tick + 500) tick = now - 5;  /* the computer slept: do not race to catch up */
    }
    tick += 5;

    if (scene >= 0) { sim_step(&S, &T); td_step(&T, S.ms); }
    else {
      while (replay && !replay_over && replay_next * 1000 <= tick) {
        can_receive(&replay_frame, tick);
        replay_over = !replay_read();
      }
      T.now_ms = monitor ? tick : T.now_ms;
      if (!monitor) td_step(&T, tick);
    }
    if (!monitor) {
      for (; sent_seq < T.event_seq; sent_seq++) {
        if (T.event_seq - sent_seq > TD_EVENTS) sent_seq = T.event_seq - TD_EVENTS;
        td_frame_t f = td_can_event(&T.event[sent_seq % TD_EVENTS]);
        can_send(&f, tick);
      }
      if (tick % 50 == 0) { td_frame_t f[TD_CAN_LIVE_FRAMES]; td_can_live(&T, f); for (int i = 0; i < TD_CAN_LIVE_FRAMES; i++) can_send(&f[i], tick); }
    } else if (can_fd >= 0 && !td_locked(&T) && ask < TD_P_COUNT + TD_C_COUNT * TD_PTS && tick - last_ask >= 20) {
      /* Read the box's tune once: a "set" to not-a-number is refused and answered with the real value. */
      td_frame_t f = ask < TD_P_COUNT ? td_can_make_set(-1, ask, 0) : td_can_make_set((ask - TD_P_COUNT) / TD_PTS, (ask - TD_P_COUNT) % TD_PTS, 0);
      f.data[4] = 0x7F; f.data[5] = 0xC0; f.data[6] = f.data[7] = 0;
      ack_seen = false;
      can_send(&f, tick);
      last_ask = tick; ask++;
    }
    if (tick % 50 == 0) for (int i = 0; i < CLIENTS; i++) if (cl[i].fd >= 0 && cl[i].live) {
      static char buf[32768];
      int k = snprintf(buf, sizeof buf, "data: ");
      k += tb_frame(&T, cl[i].seq, buf + k, (int)sizeof buf - k - 4);
      cl[i].seq = T.event_seq;
      memcpy(buf + k, "\n\n", 2);
      push(&cl[i], buf, (size_t)k + 2);
    }
    if (once && (replay ? replay_over : S.ms >= SIM_LAUNCH_MS + 14000)) break;
  }
  if (once) {
    static char buf[32768];
    tb_frame(&T, 0, buf, sizeof buf); puts(buf);
    if (scene >= 0) { tb_slip(&S, buf, sizeof buf); puts(buf); }
  }
  if (record) fclose(record);
  return 0;
}
