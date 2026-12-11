-- Defer secondary indexes until the application actually filters on these fields.
drop index if exists public.idx_vocabulary_entry_kind;
drop index if exists public.idx_vocabulary_normalized_headword;
drop index if exists public.idx_vocabulary_word_classes_class;
