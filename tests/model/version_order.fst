(* `order` in cloudflare/get.js, written down again: that it is a strict total order, for tags of any
   size and number. The words of a trial part are numbered in the order of their letters.
   tests/model/order.exhaust.ts holds `order` against `isNewer` of the app. *)
module Version_order

type part = | Num : nat -> part | Word : nat -> part
type tag = { major: nat; minor: nat; patch: nat; trial: list part }  (* [] : a finished one *)

let cmp (a b: nat) : int = if a < b then -1 else if a > b then 1 else 0
let step (x y: part) : int =
  match x, y with
  | Num a, Num b -> cmp a b
  | Word a, Word b -> cmp a b
  | Num _, Word _ -> -1
  | Word _, Num _ -> 1
let rec steps (a b: list part) : int =
  match a, b with
  | [], [] -> 0
  | [], _ -> -1
  | _, [] -> 1
  | x :: xs, y :: ys -> if step x y <> 0 then step x y else steps xs ys

let order (a b: tag) : int =
  if a.major <> b.major then cmp a.major b.major
  else if a.minor <> b.minor then cmp a.minor b.minor
  else if a.patch <> b.patch then cmp a.patch b.patch
  else match a.trial, b.trial with
    | [], [] -> 0
    | [], _ -> 1
    | _, [] -> -1
    | _ -> steps a.trial b.trial

let rec steps_zero (a b: list part) : Lemma (steps a b = 0 <==> a == b) =
  match a, b with x :: xs, y :: ys -> steps_zero xs ys | _ -> ()
let rec steps_anti (a b: list part) : Lemma (steps a b = 0 - steps b a) =
  match a, b with x :: xs, y :: ys -> steps_anti xs ys | _ -> ()
let rec steps_trans (a b c: list part) : Lemma (requires steps a b < 0 /\ steps b c < 0) (ensures steps a c < 0) =
  match a, b, c with x :: xs, y :: ys, z :: zs -> if step x y = 0 && step y z = 0 then steps_trans xs ys zs | _ -> ()

let onlyItselfIsEqual (a b: tag) : Lemma (order a b = 0 <==> a == b) = steps_zero a.trial b.trial
let eitherWayRound (a b: tag) : Lemma (order a b = 0 - order b a) = steps_anti a.trial b.trial
let oneAfterAnother (a b c: tag) : Lemma (requires order a b < 0 /\ order b c < 0) (ensures order a c < 0) =
  if a.major = c.major && a.minor = c.minor && a.patch = c.patch && a.major = b.major && a.minor = b.minor && a.patch = b.patch
     && Cons? a.trial && Cons? b.trial && Cons? c.trial
  then steps_trans a.trial b.trial c.trial
