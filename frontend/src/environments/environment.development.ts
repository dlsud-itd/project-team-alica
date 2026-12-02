function resolveDevApiUrl(): string {
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return `http://${window.location.hostname}:5000/api/v1`;
  }
  return 'http://localhost:5000/api/v1';
}

export const environment = {
  production: false,
  get apiUrl(): string {
    return resolveDevApiUrl();
  },
};
