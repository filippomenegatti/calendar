// Servizi push dei browser: Google, Mozilla, Apple, Microsoft. L'indirizzo lo registra il telefono, quindi un utente
// potrebbe scriverci qualsiasi cosa: senza questo elenco il server manderebbe richieste dove vuole lui.
// La stessa espressione è nel vincolo del database (ultima migrazione che nomina push_subscriptions_endpoint_check).
export const PUSH_ENDPOINT = new RegExp(String.raw`^https://(fcm\.googleapis\.com|jmt17\.google\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/`);
