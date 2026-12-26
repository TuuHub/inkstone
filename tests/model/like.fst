module Like

(*
  Which texts `TEXTS_OF` in server/store.ts takes for those of a post, and what
  LIKE took before it. A name is the bytes of its UTF-8, which SQLite compares
  one after the other. tests/post-texts.test.ts holds the query against this.

  Proved, for every id and name of any length: the range takes the id itself and
  what goes by `id:` with something after it, and nothing else, and nothing of
  another post; the pattern `id:%` is within 50 bytes exactly when the id has at
  most 48; and LIKE takes what belongs to another post (two cases shown).

  Not here: that SQLite compares bytes as this says, and uses its index
  (the test), and the limit itself, which is Cloudflare's.
*)

open FStar.List.Tot

#set-options "--error_contexts true"

type byte = n: nat{n < 256}
type name = list byte

let colon : byte = 58
let semicolon : byte = 59

(* SQLite's `<` on text of the BINARY collation: memcmp, then the shorter first. *)
let rec before (a b: name) : bool =
  match a, b with
  | _, [] -> false
  | [], _ -> true
  | x :: a', y :: b' -> x < y || (x = y && before a' b')

let rec begins (p s: name) : bool =
  match p, s with
  | [], _ -> true
  | _, [] -> false
  | x :: p', y :: s' -> x = y && begins p' s'

(* body = ?1 OR (body > ?1 || ':' AND body < ?1 || ';') *)
let taken (id body: name) : bool =
  body = id || (before (id @ [colon]) body && before body (id @ [semicolon]))

let rec between (id body: name)
  : Lemma ((before (id @ [colon]) body && before body (id @ [semicolon]))
           <==> (begins (id @ [colon]) body /\ body <> id @ [colon])) =
  match id, body with
  | [], [] -> ()
  | [], _ :: _ -> ()
  | _ :: _, [] -> ()
  | _ :: id', _ :: body' -> between id' body'

let range_TakesExactlyTheTextsOfThePost (id body: name)
  : Lemma (taken id body <==> (body = id \/ (begins (id @ [colon]) body /\ body <> id @ [colon]))) =
  between id body

(* What a name is of, `postOfBody`: up to the first `:`. *)
let rec post (body: name) : name =
  match body with
  | [] -> []
  | c :: rest -> if c = colon then [] else c :: post rest

let rec begins_post (id body: name)
  : Lemma (requires not (mem colon id) /\ begins (id @ [colon]) body)
          (ensures post body == id) =
  match id, body with
  | _ :: id', _ :: body' -> begins_post id' body'
  | _ -> ()

let rec post_self (id: name) : Lemma (requires not (mem colon id)) (ensures post id == id) =
  match id with
  | [] -> ()
  | _ :: rest -> post_self rest

let range_TakesNothingOfAnotherPost (id body: name)
  : Lemma (requires not (mem colon id) /\ taken id body) (ensures post body == id) =
  between id body;
  if body = id then post_self id else begins_post id body

(* --- What LIKE did ------------------------------------------------------ *)

let small (c: int) : int = if c >= 65 && c <= 90 then c + 32 else c

(* `%` is 37, `_` is 95. A letter of more than one byte is not needed here: ids have none. *)
let rec like (p s: list int) : Tot bool (decreases %[length p; length s]) =
  match p, s with
  | [], [] -> true
  | [], _ -> false
  | 37 :: p', [] -> like p' s
  | 37 :: p', _ :: s' -> like p' s || like p s'
  | _, [] -> false
  | c :: p', d :: s' -> (c = 95 || small c = small d) && like p' s'

let ints (s: name) : list int = map (fun (c: byte) -> (c <: int)) s

let pattern (id: name) : name = id @ [colon; 37]

let like_PatternFitsExactlyUpTo48 (id: name)
  : Lemma (length (pattern id) <= 50 <==> length id <= 48) =
  append_length id [colon; 37]

(* `______` and `abcdef:de`, another post's. *)
let like_UnderscoreReachesAnotherPost ()
  : Lemma (like (ints (pattern [95; 95; 95; 95; 95; 95])) (ints [97; 98; 99; 100; 101; 102; 58; 100; 101])
           /\ not (taken [95; 95; 95; 95; 95; 95] [97; 98; 99; 100; 101; 102; 58; 100; 101])) =
  assert_norm (like (ints (pattern [95; 95; 95; 95; 95; 95])) (ints [97; 98; 99; 100; 101; 102; 58; 100; 101]))

(* `ABCDEF` and `abcdef:de`. *)
let like_CapitalsReachAnotherPost ()
  : Lemma (like (ints (pattern [65; 66; 67; 68; 69; 70])) (ints [97; 98; 99; 100; 101; 102; 58; 100; 101])
           /\ not (taken [65; 66; 67; 68; 69; 70] [97; 98; 99; 100; 101; 102; 58; 100; 101])) =
  assert_norm (like (ints (pattern [65; 66; 67; 68; 69; 70])) (ints [97; 98; 99; 100; 101; 102; 58; 100; 101]))
