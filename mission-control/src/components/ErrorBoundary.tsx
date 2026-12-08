import { Component, type ErrorInfo, type ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { LangContext } from '../i18n';

interface Props {
  children: ReactNode;
  /** что показать вместо стандартной заглушки */
  fallback?: ReactNode;
}

/** Ошибка в одной панели не должна ронять всю страницу: показываем заглушку и кнопку «Повторить». */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  static contextType = LangContext;
  declare context: React.ContextType<typeof LangContext>;
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[YRYS] panel crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.fallback) return this.props.fallback;
    const { t } = this.context;
    return (
      <div className="panel-error" role="alert">
        <TriangleAlert size={24} aria-hidden="true" />
        <p>{t('err.panel')}</p>
        <button className="btn" onClick={() => this.setState({ error: null })}>{t('err.retry')}</button>
      </div>
    );
  }
}
