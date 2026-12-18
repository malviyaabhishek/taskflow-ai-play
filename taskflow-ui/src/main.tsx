import React from 'react';
import ReactDOM from 'react-dom/client';
import { AuthProvider } from 'react-oidc-context';
import App from './App';
import './index.css'; // <-- Add this line!

const oidcConfig = {
    authority: 'http://localhost:8180/realms/taskflow',
    client_id: 'taskflow-ui',
    redirect_uri: 'http://localhost:5173',
};

ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <AuthProvider {...oidcConfig}>
            <App />
        </AuthProvider>
    </React.StrictMode>
);
