# Doom of Mokhaiotl simulator policy

What the simulator does on delve 8 where the sources in [`doom-facts-spec.md`](./doom-facts-spec.md)
stop. Each policy is a decision of this simulator, not a claim about the game, and names the open question
in [`doom-open-questions.md`](./doom-open-questions.md) whose answer would replace it. Policy 1 is a
**trainer policy**: it exists to make practice possible, and the UI and this file say so.

The fight uses the shared rules for everything it can: player pathing, targeting, prayers, equipment,
attacks, special attacks, supplies, the NPC attack pipeline and projectile queue, and the shared Restart
fight.

## Trainer policy

### 1. A practice start on delve 8's first tick

A run opens on delve 8's first tick with the chosen loadout at full Hitpoints, prayer and special energy,
no rocks and no Demonic Charge, on the acid the Starting acid setup lays (policy 23: delve 8's by default).
In the game a player reaches delve 8 with what delves 1 to 7 left: Demonic Charge stacks, spent supplies and
unregenerated special energy, and the acid of delves 6 and 7. The encounter's description and the infobox
say which kind of start this is. A new attempt is the ordinary Restart fight,
which opens the same kind of start again, its acid drawn afresh; leaving the encounter and coming back does
the same. A kill ends
the run with the victory screen, and the chat line gives the delve's duration only (the game's total
covers the whole run). Tests: `DoomEncounter.test.ts` "opens on tick 1 as a practice start" and "clearing
delve 8", `doomRestart.test.ts`.

## Fight policies

### 2. The prompt counts as dismissed on the opening tick

In the game the Doom does not appear until the player advances the prompt or acts. Here he appears on the
third tick of the delve (T0 = entry + 2), with the player still on the arrival tile. [Open question 17.]

### 3. His turns

After a standard attack, half his turns are Rock Throws; after a Rock Throw, 9 in 100 (the recorded 44 of
85 and 4 of 45). A charge's beam or punish between turns does not change which applies. Half of the throws
that may bring a melee charge do (33 of 58 recorded). The standard attack's style is an even draw of the
three. Beside him he licks, before any other choice, even on a turn that owes a Rock Throw. [Open questions
1, 2 and 18.]

### 4. Debris

A shattering rock marks the player's tile (the solid rock) and picks 20 to 25 other tiles of the 9 by 9 around
it, evenly; a pick off the floor, under a standing rock or on a tile the throw's other rock marked is dropped.
[Open question 3.]

### 5. Volatile earth count

An even draw from 14 to 27, on free floor away from him and the player. [Open question 4.]

### 6. Acid

Where a spray lands and how it burns follow the packets (facts spec). What they do not show is decided here:
a first tile under a rock is treated as one off the floor is (nothing lands on it and the spray goes on from
it); each later landing is an even draw among the open tiles in its reach; and one with no open tile in reach
ends the spray. [Open question 5.]

### 7. Larvae

Outside the shield phase a spawn is possible every fourth attack turn at even odds: one giant (ranged or
magic), 9 to 12 tiles from his centre along the line to the player and up to 2 either side of it, on the
floor. In the shield phase larvae of all three styles come from
one of the four sides W-S names, the first five ticks after the form change and then 4, 5 or 6 ticks apart
at even odds. [Open question 6.]

### 8. A larva blast never takes his last hitpoint

[Open question 7.]

### 9. Attacking on cooldown

A demonbane or Eye of Ayak attack on a larva or volatile earth resets the player's attack delay. On the first
tick of a melee charge that the player is set to attack him with a melee weapon, the cooldown under way is
waived once, so the punish goes at once. [Open question 8.]

### 10. The burrow's rocks, the rocks his runs break, and the slam's cover

The rocks that fall as he burrows (15 or 16, evenly) never land on the player's tile as they start to fall, or
on a standing rock; one that stands on the player's tile when it lands shoves the player off it. A run breaks
every rock under the footprint where each tick's move ends, except the rock on his centre where the run ends,
on every tick of the run, which then stops the slam (Rockblock). A slam's cover is a straight line from his centre to the tile, one
tile per step of the longer axis: a rock on it, short of the tile, covers the tile. The slam hits on its own
tick and the rocks it breaks go on the tick after (both from the packets). Under him, with no direction to
read, the eye goes south. [Open question 13.]

### 11. Waves and the earthen shield

A wave is judged against the player's tile as the tick began and the earthen shield's footprint as his turn
began, before the shield's own step: he acts first. The shield goes with the last wave, or the tick after the
one after it reaches its destination. [Open question 11.]

### 12. Loadout substitutions

Darklight, Slayer's staff (e), the Rosewood blowpipe and holy water attack as if unarmed in the simulator. The
Wiki's sets carry, in those slots, the page's own next choices: Emberlight, a Purging staff autocasting
Superior Demonbane and a Toxic blowpipe. Holy water is left out (the Scorching bow answers ranged larvae), and
the teleport slots stay empty. Max Ranged opens with the page's delve 8 swap made: the Twisted bow worn, the
Zaryte crossbow in its slot and the Book of the Dead in the first free one.

### 13. The grace period as he burrows

From the tick he starts to burrow to the tick before his burrowed form appears, nothing of his hurts the
player: his attacks, acid, larvae and their blasts. What falls due in it is spent. [Open question 14.]

### 14. His quiet ticks before a volley

No attack starts in the 6 ticks before a volley's first wave, nor on the last wave's own tick. The recordings
show attacks 10 ticks before the first wave and none 6 before; delve 8's turns, 4 ticks apart from the attack
after he surfaces, never fall between. The owed Rock Throw is forced on his last turn before that window.

### 15. A hit on him while he burrows

Between the shield's end and his burrowed form, hits land on his own health, as they do once he is burrowed,
and restart nothing. [Open question 15.]

### 16. The ground a slam throws up

Every floor tile 2 to 15 tiles from his centre with a squared distance of at most 250, delayed its distance
less 2 cycles, each graphic drawn at random from the three; a Car Slam leaves out the rocks and the tiles they
cover, a wave the rocks and the earthen shield. [Open question 23.]

### 17. A thrown rock's split point

Halfway from his centre to the player on each axis, rounded. [Open question 23.]

### 18. Volatile earth without a shield

The nodes no second destruction removes die with the last wave and go two ticks later. [Open question 20.]

### 19. Debris after his death

A rock still in the air at his death splits with all its graphics and sounds, its debris harmless and no rock
formed. [Open question 22.]

### 20. Looks drawn apart from the fight

What is only drawn (acid and rock rotations, which ground graphic a tile gets, a splat's direction, a rock
projectile's debris tile) comes from its own stream, seeded from the run's, so the fight's own rolls, and a
replay, are the same whatever is drawn.

### 21. Holding fire on a larva already killed

Once the player's hits in flight will kill a larva, the player's auto-attack holds fire on it until it is
gone, keeping the target. The captures show no attack after a killing shot; how the game stops it is not
known. [Open question 24.]

### 22. The phase of his shot clock in a burrow

Which of the two ticks his shot clock fires on is drawn at random as he starts to burrow, an even chance of
each. The captures show both, 6 or 7 ticks after the form change, and no link to his last beam. [Open
question 25.]

### 23. The acid a run opens with

The Starting acid setup has three values: None (a clean floor), Delve 8 (the default) and Deep delve. Delve 8
lays what delves 6 and 7 left, since the floor is cleared once on reaching delve 6 (facts spec); Deep delve
lays those two and then delve 8's rules four times over, as delve 12 opens. Where a real run's acid lies
follows how its earlier delves were fought, which a run that starts on delve 8 does not have, so it is drawn:

- each delve behind the run takes one side of him, an even chance of each of the four;
- delves 6 and 7 each leave 9 to 27 new pools, and each pass of delve 8's rules 12 to 20, evenly (the
  normal-mode recordings' ranges);
- up to half of a delve's pools, evenly, are laid from one place he surfaced in, anywhere his footprint fits
  the floor, and the rest from where delve 8 finds him;
- his sprays from each place are laid by the fight's own rule (facts spec, "Acid blood"), three tiles a spray
  for delves 6 and 7 and four for delve 8's rules, until the delve's new pools lie; after 200 sprays from one
  place the pools still wanted are given up.

It is drawn from the run seed alone, a stream to each delve, so the fight's own rolls are the same whatever
the floor opens with. It is the run's setup: read before the first tick, kept by a recording, and a new
attempt draws it afresh. Its pools burn as his sprays' do. [Open question 26.]
