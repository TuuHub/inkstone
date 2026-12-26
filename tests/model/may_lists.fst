(* How two changes to one list are brought together (`mixLists` in
   packages/merge/src/record.ts), written down again for lists of plain names,
   such as a post's tags. packages/merge/tests/lists.test.ts holds the real
   function against the same rules.

   Proved, for lists of any length in which no name is twice: nothing is there
   twice; a name is there exactly when both kept it, or one of them put it in;
   and those of the one whose order counts stand in that order.
   Not here: things with fields of their own, a name that is twice in one list,
   and where between those the names of the other one go. *)
module May_lists

open FStar.List.Tot
open FStar.Range

(* Whether a name stays. One that was there goes when either threw it out. *)
let stay (#a: eqtype) (was mine theirs: list a) (x: a) : bool =
  if not (mem x was) then mem x mine || mem x theirs
  else if mem x mine = mem x theirs then mem x mine
  else false

let rec insert (#a: Type) (n: nat) (x: a) (l: list a) : Tot (list a) (decreases l) =
  if n = 0 then x :: l else match l with [] -> [x] | h :: t -> h :: insert (n - 1) x t

let rec place_of (#a: eqtype) (x: a) (l: list a) : nat =
  match l with [] -> 0 | h :: t -> if h = x then 0 else 1 + place_of x t

(* Behind what the first of the two put in there. *)
let rec behind (#a: eqtype) (was other order: list a) (after: nat) : Tot nat (decreases (length order)) =
  match order with
  | [] -> after
  | h :: t ->
    if after > 0 then 1 + behind was other t (after - 1)
    else if not (mem h was) && not (mem h other) then 1 + behind was other t 0
    else 0

(* `after`: the place behind the last of the other one's that was seen, 0 before any. *)
let rec weave (#a: eqtype) (was mine theirs other order: list a) (after: nat) (rest: list a) : Tot (list a) (decreases rest) =
  match rest with
  | [] -> order
  | x :: more ->
    if not (stay was mine theirs x) then weave was mine theirs other order after more
    else if mem x order then weave was mine theirs other order (place_of x order + 1) more
    else
      let at = behind was other order after in
      weave was mine theirs other (insert at x order) (at + 1) more

let both (#a: eqtype) (was mine l: list a) : list a = filter (fun x -> mem x was && mem x mine) l

let lead (#a: eqtype) (was mine theirs: list a) : list a = if both was mine was = both was mine mine then theirs else mine
let other_of (#a: eqtype) (was mine theirs: list a) : list a = if both was mine was = both was mine mine then mine else theirs

let mix (#a: eqtype) (was mine theirs: list a) : list a =
  let other = other_of was mine theirs in
  weave was mine theirs other (filter (stay was mine theirs) (lead was mine theirs)) 0 other

(* --- What holds --------------------------------------------------------------- *)

let rec insert_mem (#a: eqtype) (n: nat) (x y: a) (l: list a)
  : Lemma (ensures mem y (insert n x l) = (y = x || mem y l)) (decreases l) =
  if n = 0 then () else match l with [] -> () | _ :: t -> insert_mem (n - 1) x y t

let rec insert_once (#a: eqtype) (n: nat) (x: a) (l: list a)
  : Lemma (requires noRepeats l /\ not (mem x l)) (ensures noRepeats (insert n x l)) (decreases l) =
  if n = 0 then () else match l with [] -> () | h :: t -> insert_once (n - 1) x t; insert_mem (n - 1) x h t

let rec insert_filter (#a: eqtype) (f: a -> bool) (n: nat) (x: a) (l: list a)
  : Lemma (requires not (f x)) (ensures filter f (insert n x l) == filter f l) (decreases l) =
  if n = 0 then () else match l with [] -> () | _ :: t -> insert_filter f (n - 1) x t

let rec weave_once (#a: eqtype) (was mine theirs other order: list a) (after: nat) (rest: list a)
  : Lemma (requires noRepeats order) (ensures labeled range_0 "NamesOnce" (b2t (noRepeats (weave was mine theirs other order after rest)))) (decreases rest) =
  match rest with
  | [] -> ()
  | x :: more ->
    if not (stay was mine theirs x) then weave_once was mine theirs other order after more
    else if mem x order then weave_once was mine theirs other order (place_of x order + 1) more
    else begin
      let at = behind was other order after in
      insert_once at x order;
      weave_once was mine theirs other (insert at x order) (at + 1) more
    end

let rec weave_mem (#a: eqtype) (was mine theirs other order: list a) (after: nat) (rest: list a) (y: a)
  : Lemma (ensures labeled range_0 "NothingLostNothingMade" (mem y (weave was mine theirs other order after rest) == (mem y order || (mem y rest && stay was mine theirs y)))) (decreases rest) =
  match rest with
  | [] -> ()
  | x :: more ->
    if not (stay was mine theirs x) then weave_mem was mine theirs other order after more y
    else if mem x order then weave_mem was mine theirs other order (place_of x order + 1) more y
    else begin
      let at = behind was other order after in
      insert_mem at x y order;
      weave_mem was mine theirs other (insert at x order) (at + 1) more y
    end

let rec weave_order (#a: eqtype) (was mine theirs other order: list a) (f: a -> bool) (after: nat) (rest: list a)
  : Lemma (requires forall y. f y /\ stay was mine theirs y ==> mem y order)
          (ensures labeled range_0 "OrderOfOneStands" (filter f (weave was mine theirs other order after rest) == filter f order)) (decreases rest) =
  match rest with
  | [] -> ()
  | x :: more ->
    if not (stay was mine theirs x) then weave_order was mine theirs other order f after more
    else if mem x order then weave_order was mine theirs other order f (place_of x order + 1) more
    else begin
      let at = behind was other order after in
      insert_filter f at x order;
      FStar.Classical.forall_intro (fun y -> insert_mem at x y order);
      weave_order was mine theirs other (insert at x order) f (at + 1) more
    end

let rec filter_once (#a: eqtype) (f: a -> bool) (l: list a)
  : Lemma (requires noRepeats l) (ensures noRepeats (filter f l)) =
  match l with
  | [] -> ()
  | h :: t -> filter_once f t; mem_filter_spec f h t
and mem_filter_spec (#a: eqtype) (f: a -> bool) (y: a) (l: list a)
  : Lemma (mem y (filter f l) = (mem y l && f y)) =
  match l with [] -> () | _ :: t -> mem_filter_spec f y t

let names_once (#a: eqtype) (was mine theirs: list a)
  : Lemma (requires noRepeats mine /\ noRepeats theirs)
          (ensures labeled range_0 "NamesOnce" (b2t (noRepeats (mix was mine theirs)))) =
  let l = lead was mine theirs in
  filter_once (stay was mine theirs) l;
  weave_once was mine theirs (other_of was mine theirs) (filter (stay was mine theirs) l) 0 (other_of was mine theirs)

(* Said here without `stay`: what was there needs both, what is new needs one. *)
let nothing_lost_nothing_made (#a: eqtype) (was mine theirs: list a) (x: a)
  : Lemma (labeled range_0 "NothingLostNothingMade"
             (mem x (mix was mine theirs) == (if mem x was then mem x mine && mem x theirs else mem x mine || mem x theirs))) =
  let l = lead was mine theirs in
  let o = other_of was mine theirs in
  mem_filter_spec (stay was mine theirs) x l;
  weave_mem was mine theirs o (filter (stay was mine theirs) l) 0 o x

let in_list (#a: eqtype) (l: list a) (y: a) : bool = mem y l

let rec filter_all (#a: eqtype) (f: a -> bool) (l: list a)
  : Lemma (requires forall y. mem y l ==> f y) (ensures filter f l == l) =
  match l with [] -> () | _ :: t -> filter_all f t

(* Theirs counts where mine left what both had in its order, and else mine. *)
let order_of_one_stands (#a: eqtype) (was mine theirs: list a)
  : Lemma (let counts = if both was mine was = both was mine mine then theirs else mine in
           labeled range_0 "OrderOfOneStands" (filter (in_list counts) (mix was mine theirs) == filter (stay was mine theirs) counts)) =
  let l = lead was mine theirs in
  let o = other_of was mine theirs in
  let order = filter (stay was mine theirs) l in
  FStar.Classical.forall_intro (fun y -> mem_filter_spec (stay was mine theirs) y l);
  weave_order was mine theirs o order (in_list l) 0 o;
  filter_all (in_list l) order
