import {Component, type ErrorInfo, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './premiumGlass.css';

interface ErrorBoundaryState {
  hasError: boolean;
}

class RootErrorBoundary extends Component<{children: ReactNode}, ErrorBoundaryState> {
  state: ErrorBoundaryState = {hasError: false};

  static getDerivedStateFromError(): ErrorBoundaryState {
    return {hasError: true};
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Boslah render error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="w-screen h-[100dvh] bg-[#141412] text-[#E5DEC9] flex flex-col items-center justify-center gap-4 p-6 text-center"
        >
          <p className="text-sm font-medium opacity-85">
            حدث تعثر غير متوقع أثناء عرض المصحف.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-full border border-white/20 bg-white/10 text-xs font-semibold"
          >
            إعادة التحميل
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
