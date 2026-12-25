import { Component } from 'react';

/**
 * Catches an error while a page is drawn: that page says so, and the menu, the other page and the task panel go on.
 * Without it one odd file makes the whole window white. `report` keeps the error in the crash reports.
 * @extends {Component<{ page: string, report: (e: any) => void, children: any }, { error: any, page: string }>}
 */
export default class PageNet extends Component {
  /** @param {any} props */
  constructor(props) { super(props); this.state = { error: null, page: props.page }; }
  /** @param {any} error */
  static getDerivedStateFromError(error) { return { error }; }
  /** Another page is another try. @param {any} props @param {any} state */
  static getDerivedStateFromProps(props, state) { return props.page === state.page ? null : { page: props.page, error: null }; }
  /** @param {any} error */
  componentDidCatch(error) { this.props.report(error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page"><section className="card" role="alert">
        <h2>This page can’t be shown</h2>
        <p>Something in it went wrong. Your chapters are not affected. The other pages work as before.</p>
        <p className="muted small">{String(this.state.error?.message || this.state.error)}</p>
        <div className="row"><button className="primary" onClick={() => this.setState({ error: null })}>Try again</button></div>
        <p className="muted small">If it stays like this, the report in Settings › Crash reports says what happened. Nothing is sent by itself.</p>
      </section></div>
    );
  }
}
