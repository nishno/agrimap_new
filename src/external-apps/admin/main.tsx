import '../../index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { Toaster } from 'sonner';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { AdminControlEngine } from './AdminControlEngine';

const rootEl = document.getElementById('root');
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <ErrorBoundary>
      <AdminControlEngine />
      <Toaster position="top-right" richColors closeButton />
    </ErrorBoundary>
  );
}
