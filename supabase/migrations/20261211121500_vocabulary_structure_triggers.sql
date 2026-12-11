-- Keep vocabulary cache metadata in sync with all dictionary structure tables.
drop trigger if exists vocabulary_class_catalog_manifest_after_change on public.vocabulary_class_catalog;
create trigger vocabulary_class_catalog_manifest_after_change
  after insert or update or delete or truncate on public.vocabulary_class_catalog
  for each statement execute function public.bump_vocabulary_manifest();

-- Maintain audit timestamps on editable child records.
create or replace function public.set_vocabulary_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at = clock_timestamp();
  return new;
end;
$$;

revoke all on function public.set_vocabulary_updated_at() from public,anon,authenticated;

drop trigger if exists vocabulary_senses_set_updated_at on public.vocabulary_senses;
create trigger vocabulary_senses_set_updated_at
  before update on public.vocabulary_senses
  for each row execute function public.set_vocabulary_updated_at();

drop trigger if exists vocabulary_grammar_set_updated_at on public.vocabulary_grammar;
create trigger vocabulary_grammar_set_updated_at
  before update on public.vocabulary_grammar
  for each row execute function public.set_vocabulary_updated_at();

drop trigger if exists vocabulary_word_classes_manifest_after_change on public.vocabulary_word_classes;
create trigger vocabulary_word_classes_manifest_after_change
  after insert or update or delete or truncate on public.vocabulary_word_classes
  for each statement execute function public.bump_vocabulary_manifest();

update public.vocabulary_manifest
set version=version+1,row_count=(select count(*) from public.vocabulary),updated_at=clock_timestamp()
where singleton is true;
