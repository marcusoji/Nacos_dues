import { Component, type ErrorInfo, type ReactNode } from 'react';
import styles from './ErrorBoundary.module.css';

type State = { error?: Error };

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('NACOS page crashed', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <main className={styles.page}>
      <section className={styles.card} role="alert">
        <span className={styles.mark} aria-hidden="true">!</span>
        <h1>Something went wrong</h1>
        <p>We could not finish loading this page. Reload it and try again. If the problem continues, check your connection or contact support.</p>
        <button type="button" onClick={() => window.location.reload()}>Reload the page</button>
      </section>
    </main>;
  }
}
