import '../../lib/leafletSafety';
import 'leaflet/dist/leaflet.css';
import '../../index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { LanguageProvider } from '../../contexts/LanguageContext';
import { RuntimeConfigProvider } from '../../contexts/RuntimeConfigContext';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { HardwareHubApp } from './HardwareHubApp';

const rootEl = document.getElementById('root');
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <ErrorBoundary>
      <LanguageProvider>
        <RuntimeConfigProvider>
          <HardwareHubApp />
        </RuntimeConfigProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}
