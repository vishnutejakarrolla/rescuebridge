import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Phone, RotateCcw } from 'lucide-react';
import { EmergencyActionLink } from './EmergencyActionLink';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[RescueBridge ErrorBoundary]', error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <section
          role="alert"
          className="bg-[#FFFFFF] border border-[#F2C7C4] rounded-xl p-6 sm:p-8 max-w-xl mx-auto space-y-4 my-6"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#FDF1F0] text-[#D94A43] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-bold text-[#202522]">
                This view ran into an unexpected error
              </h1>
              <p className="text-xs sm:text-sm text-[#555A55]">
                If you are in an active emergency, call emergency services immediately instead of waiting for the page to reload.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <EmergencyActionLink
              number="112"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D94A43] hover:bg-[#C23E37] text-white text-xs sm:text-sm font-semibold"
            >
              <Phone className="w-4 h-4" aria-hidden="true" />
              Call Emergency 112
            </EmergencyActionLink>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false });
                window.location.assign('/');
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[#E9EAE6] bg-[#FFFFFF] hover:bg-[#F8F8F6] text-xs sm:text-sm font-semibold text-[#202522] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Reload RescueBridge
            </button>
          </div>
        </section>
      );
    }

    return this.props.children;
  }
}
