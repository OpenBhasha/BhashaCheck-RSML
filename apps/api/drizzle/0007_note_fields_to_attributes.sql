UPDATE "segments" SET
  "attributes" = (
    SELECT json_object_agg(split_part(pair, '=', 1), substr(pair, strpos(pair, '=') + 1) ORDER BY position)
    FROM regexp_split_to_table("segments"."note", '; ') WITH ORDINALITY AS field(pair, position)
  ),
  "note" = ''
WHERE "note" ~ '^[a-z_]+=[^;|\s]*(; [a-z_]+=[^;|\s]*)+$';
