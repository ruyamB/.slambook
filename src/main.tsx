import { Buffer } from 'buffer';
if (typeof window !== 'undefined') {
  (window as any).Buffer = (window as any).Buffer || Buffer;
  (window as any).global = (window as any).global || window;
  (window as any).process = (window as any).process || { env: {} };
}

import { StrictMode, Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { WalletAuthProvider } from './context/WalletAuthContext';
import './index.css';
import App from './App.tsx';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class RootErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[Slambook Error Boundary]', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="grid min-h-dvh place-items-center bg-[linear-gradient(180deg,#9fc2ec,#d4cdf4)] p-6 text-center text-ink">
          <div>
            <p className="pixel text-7xl">something broke</p>
            <p className="whisper mt-2 text-2xl text-ink-soft">the dream slipped.</p>
            <p className="mx-auto mt-4 max-w-md text-base">{this.state.error?.message || 'Something broke while drawing the page.'}</p>
            <button onClick={() => { window.location.href = '/'; }} className="rpg rpg-dream mt-6 text-xl">
              <span className="cursor" aria-hidden />
              <span>Wake up again</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <WalletAuthProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </WalletAuthProvider>
    </RootErrorBoundary>
  </StrictMode>,
);

