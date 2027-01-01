import '../../index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { Toaster } from 'sonner';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { LanguageProvider } from '../../contexts/LanguageContext';
import { AuditJournalApp } from './AuditJournalApp';

const rootEl = document.getElementById('root');
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <ErrorBoundary>
      <LanguageProvider>
        <AuditJournalApp />
        <Toaster position="top-right" richColors closeButton />
      </LanguageProvider>
    </ErrorBoundary>
  );
}
