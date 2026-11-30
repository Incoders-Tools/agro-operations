// Proxy only in the loopback development preview. The API owns every auth and data check.
// The launcher passes the API port it chose; 5081 is the default.
const apiPort = /^\d{2,5}$/.test(process.env.AGRO_API_PORT ?? '') ? process.env.AGRO_API_PORT : '5081';
export default {
  async rewrites() {
    return process.env.NODE_ENV === 'development' && process.env.LOCAL_PREVIEW === '1'
      ? [{ source: '/api/v1/:path*', destination: `http://127.0.0.1:${apiPort}/api/v1/:path*` }]
      : [];
  },
};
