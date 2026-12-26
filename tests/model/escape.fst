module Escape

(*
  What is written for HTML, XML and Typst in place of the signs that would mean
  something there: `escape` in html.ts and paper.ts of packages/text,
  html.ts of packages/typst, shared/caption.ts and server/reader.ts, `escapeHtml` in shared/blocks/safe.ts,
  `safe` in shared/text/code.ts, `escape` in server/feed.ts, and `quoted` in
  write.ts of packages/typst. They are written down here again,
  and tests/escapes.test.ts holds them against these rules.

  Proved, for every text of any length: no sign that would end a value or begin
  a tag is left; every `&` begins one of the references that are written here;
  reading those references gives the text back; a feed loses only the letters
  that XML cannot say; and in a Typst string no quote or backslash of the text
  stands by itself.

  Not here: `again` in safe.ts, which keeps the references a template wrote, and
  `plain` in write.ts, which only Typst itself can read back. A letter is one of
  F*'s, so half of a pair is none.
*)

open FStar.List.Tot

(* So that what fails is named. *)
#set-options "--error_contexts true"

type text = list Char.char

(* --- HTML ----------------------------------------------------------------- *)

(* html.ts, paper.ts, caption.ts, reader.ts, plain.ts, make.ts and code.ts. *)
let html (c: Char.char) : text =
  if c = '&' then ['&'; 'a'; 'm'; 'p'; ';']
  else if c = '<' then ['&'; 'l'; 't'; ';']
  else if c = '>' then ['&'; 'g'; 't'; ';']
  else if c = '"' then ['&'; 'q'; 'u'; 'o'; 't'; ';']
  else [c]

(* safe.ts, for values that may stand in either kind of quotes. *)
let either (c: Char.char) : text =
  if c = '\'' then ['&'; '#'; '3'; '9'; ';'] else html c

let rec written (say: Char.char -> text) (s: text) : text =
  match s with
  | [] -> []
  | c :: rest -> say c @ written say rest

(* A reference, read as a browser reads those that are written here. *)
let rec read (s: text) : Tot text (decreases length s) =
  match s with
  | '&' :: 'a' :: 'm' :: 'p' :: ';' :: rest -> '&' :: read rest
  | '&' :: 'l' :: 't' :: ';' :: rest -> '<' :: read rest
  | '&' :: 'g' :: 't' :: ';' :: rest -> '>' :: read rest
  | '&' :: 'q' :: 'u' :: 'o' :: 't' :: ';' :: rest -> '"' :: read rest
  | '&' :: '#' :: '3' :: '9' :: ';' :: rest -> '\'' :: read rest
  | c :: rest -> c :: read rest
  | [] -> []

(* Whether every `&` is the beginning of a reference. *)
let begins (s: text) : bool =
  match s with
  | 'a' :: 'm' :: 'p' :: ';' :: _ -> true
  | 'l' :: 't' :: ';' :: _ -> true
  | 'g' :: 't' :: ';' :: _ -> true
  | 'q' :: 'u' :: 'o' :: 't' :: ';' :: _ -> true
  | '#' :: '3' :: '9' :: ';' :: _ -> true
  | _ -> false

let rec referred (s: text) : bool =
  match s with
  | [] -> true
  | c :: rest -> (c <> '&' || begins rest) && referred rest

let breaks (c: Char.char) : bool = c = '<' || c = '>' || c = '"'

#push-options "--fuel 8 --ifuel 4"

let rec html_NothingRawIsLeft (s: text)
  : Lemma (forall (c: Char.char). mem c (written html s) ==> not (breaks c)) =
  match s with
  | [] -> ()
  | c :: rest ->
    html_NothingRawIsLeft rest;
    FStar.Classical.forall_intro (fun x -> append_mem (html c) (written html rest) x)

let rec either_NothingRawIsLeft (s: text)
  : Lemma (forall (c: Char.char). mem c (written either s) ==> not (breaks c) /\ c <> '\'') =
  match s with
  | [] -> ()
  | c :: rest ->
    either_NothingRawIsLeft rest;
    FStar.Classical.forall_intro (fun x -> append_mem (either c) (written either rest) x)

let rec html_EveryAmpersandIsAReference (s: text)
  : Lemma (referred (written html s)) =
  match s with
  | [] -> ()
  | _ :: rest -> html_EveryAmpersandIsAReference rest

let rec either_EveryAmpersandIsAReference (s: text)
  : Lemma (referred (written either s)) =
  match s with
  | [] -> ()
  | _ :: rest -> either_EveryAmpersandIsAReference rest

let rec html_ReadingItGivesTheText (s: text)
  : Lemma (read (written html s) == s) =
  match s with
  | [] -> ()
  | _ :: rest -> html_ReadingItGivesTheText rest

let rec either_ReadingItGivesTheText (s: text)
  : Lemma (read (written either s) == s) =
  match s with
  | [] -> ()
  | _ :: rest -> either_ReadingItGivesTheText rest

(* --- A feed --------------------------------------------------------------- *)

(* What XML has no way to say at all. *)
let unsayable (c: Char.char) : bool =
  let n = Char.int_of_char c in
  n <= 8 || n = 11 || n = 12 || (n >= 14 && n <= 31) || n = 65534 || n = 65535

(* feed.ts: the sign by its number, then what cannot be said is left out. *)
let xml (c: Char.char) : text =
  if c = '&' then ['&'; '#'; '3'; '8'; ';']
  else if c = '<' then ['&'; '#'; '6'; '0'; ';']
  else if c = '>' then ['&'; '#'; '6'; '2'; ';']
  else if c = '"' then ['&'; '#'; '3'; '4'; ';']
  else if unsayable c then []
  else [c]

let rec numbered (s: text) : Tot text (decreases length s) =
  match s with
  | '&' :: '#' :: '3' :: '8' :: ';' :: rest -> '&' :: numbered rest
  | '&' :: '#' :: '6' :: '0' :: ';' :: rest -> '<' :: numbered rest
  | '&' :: '#' :: '6' :: '2' :: ';' :: rest -> '>' :: numbered rest
  | '&' :: '#' :: '3' :: '4' :: ';' :: rest -> '"' :: numbered rest
  | c :: rest -> c :: numbered rest
  | [] -> []

(* The letters that XML 1.0 has: its production `Char`. *)
let sayable (c: Char.char) : bool =
  let n = Char.int_of_char c in
  n = 9 || n = 10 || n = 13 || (n >= 32 && n <= 55295) || (n >= 57344 && n <= 65533) || n >= 65536

let rec xml_NothingRawIsLeft (s: text)
  : Lemma (forall (c: Char.char). mem c (written xml s) ==> not (breaks c) /\ sayable c) =
  match s with
  | [] -> ()
  | c :: rest ->
    xml_NothingRawIsLeft rest;
    FStar.Classical.forall_intro (fun x -> append_mem (xml c) (written xml rest) x)

let rec xml_OnlyTheUnsayableIsLost (s: text)
  : Lemma (numbered (written xml s) == filter sayable s) =
  match s with
  | [] -> ()
  | _ :: rest -> xml_OnlyTheUnsayableIsLost rest

(* --- A Typst string ------------------------------------------------------- *)

(* typst.ts: a backslash before each quote and backslash. *)
let typst (c: Char.char) : text =
  if c = '\\' || c = '"' then ['\\'; c] else [c]

(* What stands between the quotes, read as Typst reads it: None where the string ends too soon. *)
let rec inside (s: text) : Tot (option text) (decreases length s) =
  match s with
  | [] -> Some []
  | '\\' :: c :: rest -> (match inside rest with Some t -> Some (c :: t) | None -> None)
  | c :: rest -> if c = '"' || c = '\\' then None else (match inside rest with Some t -> Some (c :: t) | None -> None)

let rec typst_TheStringEndsWhereItShould (s: text)
  : Lemma (inside (written typst s) == Some s) =
  match s with
  | [] -> ()
  | _ :: rest -> typst_TheStringEndsWhereItShould rest

#pop-options
