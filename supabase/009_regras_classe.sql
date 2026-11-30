-- ══════════════════════════════════════════════════════════════════════════
-- 009 — Regras de classificação ("lembrar sempre")
--  A consultora classifica um lançamento (ex: "Pagamento de conta Enel SP")
--  como Custo fixo e pede para lembrar. Todo extrato/fatura enviado depois,
--  com a mesma descrição, já chega classificado.
--  • cliente_id nulo = vale para todos os clientes; preenchido = só aquele.
--  • chave = descrição normalizada (sem acento, número e palavras genéricas).
-- Rode uma vez no projeto triad-mirror. Pode rodar de novo sem problema.
-- ══════════════════════════════════════════════════════════════════════════
create table if not exists public.mirror_regras_classe (
    id              uuid primary key default gen_random_uuid(),
    cliente_id      uuid references public.mirror_clientes(id) on delete cascade,
    chave           text not null,
    exemplo         text,
    classe          text not null,
    criado_por      text,
    criado_por_id   text,
    criado_em       timestamptz not null default now()
);
create unique index if not exists mirror_regras_classe_unica
    on public.mirror_regras_classe (coalesce(cliente_id, '00000000-0000-0000-0000-000000000000'::uuid), chave);
alter table public.mirror_regras_classe enable row level security;   -- sem políticas: só a chave secreta do servidor acessa
