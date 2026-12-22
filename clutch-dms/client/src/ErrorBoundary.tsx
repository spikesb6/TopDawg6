import { Component, type ReactNode } from 'react';

/** Keeps one broken screen from blanking the whole app; the menu stays usable. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="page">
        <h1>This screen hit a problem</h1>
        <p>Your posted entries are safe. Try the screen again, or pick another from the menu.</p>
        <button className="btn primary" onClick={() => this.setState({ failed: false })}>Try again</button>
      </div>
    );
  }
}
