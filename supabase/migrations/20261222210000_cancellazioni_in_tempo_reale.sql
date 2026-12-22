-- 0.14.0: le cancellazioni arrivano subito agli altri telefoni.
-- L'app ascolta le modifiche filtrando per circle_id; senza "replica identity full" una riga cancellata
-- viene annunciata con la sola chiave primaria, il filtro non la riconosce e l'avviso si perde.
alter table public.events replica identity full;
alter table public.members replica identity full;
alter table public.families replica identity full;
