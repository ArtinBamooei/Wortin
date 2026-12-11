-- Cover the class-catalog foreign key and class-filter joins.
create index if not exists idx_vocabulary_word_classes_class
  on public.vocabulary_word_classes(class_code,vocabulary_id);
