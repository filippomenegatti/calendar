-- Sposta pg_net fuori dallo schema public (le sue funzioni restano nello schema "net")
drop extension if exists pg_net;
create extension pg_net with schema extensions;
