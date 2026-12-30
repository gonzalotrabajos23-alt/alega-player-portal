-- Propuesta de migración para la integración Ordenador Central ↔ Alega Player.
-- Revisada contra el esquema actual. NO ejecutar automáticamente desde la aplicación.
-- Añade permisos mínimos de tabla + políticas RLS para escritura staff en docs.
-- Habilita Postgres Changes para docs, tareas y registros.
-- No modifica filas existentes ni las políticas de tareas/registros.

begin;

-- Los GRANT habilitan el acceso a través de Data API; RLS sigue limitando
-- qué filas puede escribir cada usuario. Solo preparadores pasan private.es_staff().
grant select, insert, update, delete on table public.docs to authenticated;

-- La suscripción de docs filtra por coleccion; FULL permite que DELETE
-- incluya esa columna antigua y que Realtime pueda aplicar el filtro.
alter table public.docs replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'docs'
      and policyname = 'docs_staff_insert'
  ) then
    create policy docs_staff_insert
      on public.docs for insert to authenticated
      with check (private.es_staff());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'docs'
      and policyname = 'docs_staff_update'
  ) then
    create policy docs_staff_update
      on public.docs for update to authenticated
      using (private.es_staff())
      with check (private.es_staff());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'docs'
      and policyname = 'docs_staff_delete'
  ) then
    create policy docs_staff_delete
      on public.docs for delete to authenticated
      using (private.es_staff());
  end if;

end
$$;

do $$
declare
  t text;
begin
  if not exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    raise exception 'No existe la publicación supabase_realtime; revisar el proyecto antes de continuar.';
  end if;

  foreach t in array array['docs', 'tareas', 'registros'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;

commit;

-- Verificación posterior (solo lectura):
-- select tablename from pg_publication_tables
-- where pubname = 'supabase_realtime' and schemaname = 'public'
--   and tablename in ('docs', 'tareas', 'registros')
-- order by tablename;
--
-- select policyname, cmd, roles, qual, with_check
-- from pg_policies
-- where schemaname = 'public' and tablename = 'docs'
-- order by policyname;
--
-- select has_table_privilege('authenticated', 'public.docs', 'INSERT'),
--        has_table_privilege('authenticated', 'public.docs', 'UPDATE'),
--        has_table_privilege('authenticated', 'public.docs', 'DELETE');
