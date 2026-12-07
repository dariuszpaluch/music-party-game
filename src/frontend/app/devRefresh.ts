// Dev only (index.ejs loads it when the Vite client is on): installs the React Fast Refresh runtime before any
// React module runs. The plugin puts this into index.html, but Express renders our page, and the CSP blocks inline scripts.
import '@vitejs/plugin-react/preamble';
