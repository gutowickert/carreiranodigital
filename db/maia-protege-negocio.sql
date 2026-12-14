-- Maia (14/12): negócio protegido não pode ser apagado.
-- Nasceu porque o "TESTE · Revisão Meta" (o negócio que o revisor da Meta usa na análise do app) sumiu do banco no meio da
-- análise. Marca: contexto.protegido = true (e contexto.obs dizendo por quê). Pra apagar de propósito: tira a marca antes.
create or replace function maia_protege_negocio() returns trigger language plpgsql as $$
begin
  if coalesce(old.contexto->>'protegido', '') = 'true' then
    raise exception 'Negócio protegido (%): % Tira contexto.protegido antes de apagar.', old.nome, coalesce(old.contexto->>'obs', '');
  end if;
  return old;
end $$;

drop trigger if exists trg_maia_protege_negocio on maia_negocios;
create trigger trg_maia_protege_negocio before delete on maia_negocios
  for each row execute function maia_protege_negocio();

update maia_negocios set contexto = coalesce(contexto, '{}'::jsonb) || '{"protegido": true}'::jsonb
 where id = 'b2f7bc3e-eabf-4a08-bf44-686eafae2af2';
