-- RADAR DI MERCATO: tabelle e protezioni.
-- Prima crea il tuo utente (Authentication > Users > Add user), poi esegui tutto questo in SQL Editor.
-- Solo gli utenti che esistono adesso potranno leggere e scrivere. Si può rieseguire senza perdere dati.

do $$ begin
  if not exists (select 1 from auth.users) then
    raise exception 'Crea prima il tuo utente: Authentication > Users > Add user';
  end if;
end $$;

-- Chi può usare l'app. Nessuno può aggiungersi da solo: si modifica solo da qui.
create table if not exists public.utenti_radar (
  user_id uuid primary key references auth.users on delete cascade
);
insert into public.utenti_radar select id from auth.users on conflict do nothing;

-- Titoli da seguire
create table if not exists public.watchlist (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  ticker text not null check (ticker ~ '^[A-Z0-9][A-Z0-9.=^-]{0,14}$'),
  aggiunto timestamptz not null default now(),
  primary key (user_id, ticker)
);

-- Diario delle operazioni
create table if not exists public.diario (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  stato text not null default 'Aperta' check (stato in ('Aperta', 'Chiusa')),
  ticker text not null check (char_length(ticker) <= 15),
  valuta text not null default 'EUR',
  data_entrata date not null default current_date,
  prezzo_entrata numeric not null check (prezzo_entrata > 0),
  cambio_entrata numeric not null default 1 check (cambio_entrata > 0),
  quantita numeric not null check (quantita > 0),
  stop numeric not null,
  obiettivo numeric,
  motivo text not null,
  data_uscita date,
  prezzo_uscita numeric,
  cambio_uscita numeric,
  motivo_uscita text,
  lezione text
);

-- Dati calcolati: li scrive solo GitHub Actions con la chiave segreta
create table if not exists public.dati (
  chiave text primary key,
  aggiornato timestamptz not null default now(),
  contenuto jsonb not null
);

alter table public.utenti_radar enable row level security;
alter table public.watchlist enable row level security;
alter table public.diario enable row level security;
alter table public.dati enable row level security;

revoke all on public.utenti_radar, public.watchlist, public.diario, public.dati from anon, authenticated;
grant select on public.utenti_radar, public.dati to authenticated;
grant select, insert, update, delete on public.watchlist, public.diario to authenticated;
grant select, insert, update, delete on public.utenti_radar, public.watchlist, public.diario, public.dati to service_role;

drop policy if exists "vede se stesso" on public.utenti_radar;
create policy "vede se stesso" on public.utenti_radar for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "propria watchlist" on public.watchlist;
create policy "propria watchlist" on public.watchlist for all to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from public.utenti_radar))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.utenti_radar));

drop policy if exists "proprio diario" on public.diario;
create policy "proprio diario" on public.diario for all to authenticated
  using (user_id = (select auth.uid()) and exists (select 1 from public.utenti_radar))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.utenti_radar));

drop policy if exists "dati agli utenti del radar" on public.dati;
create policy "dati agli utenti del radar" on public.dati for select to authenticated
  using (exists (select 1 from public.utenti_radar));

-- Watchlist iniziale (solo se è vuota)
insert into public.watchlist (user_id, ticker)
select u.user_id, t from public.utenti_radar u, unnest(array[
  'AAPL','MSFT','NVDA','AMZN','GOOGL','META','TSLA','AMD','ASML','TSM','PLTR','NFLX','JPM','XOM','LLY','NVO','KO','COIN',
  'ENI.MI','ISP.MI','UCG.MI','STLAM.MI','RACE.MI','LDO.MI','SPY','QQQ','GLD']) as t
where not exists (select 1 from public.watchlist);
