// A trial starts at the last completed turn and ends after the player's
// turn. The labels and checks use the same public rows as the table compass.
'use strict';
(() => {
  const U=globalThis.MTG;
  const own=['life','creatures','lands'];
  const rival=['pressure','commander','eliminate'];
  const valid=ok=>{if(!ok)throw new Error('This trial does not match the recording.');};
  const value=(row,kind,seat)=>{
    if(kind==='eliminate')return Number(row.out);
    if(kind==='pressure')return row.life;
    if(kind==='commander')return Math.max(0,...row.incoming.filter(x=>x.owner===seat).map(x=>x.total));
    return row[kind];
  };

  // A link is just a deck name. Always derive the objective and both players
  // from a local, validated exhibition. Never accept a supplied board or goal.
  U.turnTrial = (replay,deck,{turn,kind,target}) => {
    valid(replay?.pod && !replay.session && Number.isInteger(turn) && turn>=2 && turn<=replay.frames.length);
    const before=replay.frames[turn-2],after=replay.frames[turn-1];
    const seat=after.seats.findIndex(s=>s.active);
    valid(seat>=0 && before.seats[seat].name===deck && !before.seats[seat].out && !after.seats[seat].out);
    valid(Number.isInteger(target) && target>=0 && target<4 && !before.seats[target].out &&
      (seat===target ? own : rival).includes(kind));
    valid(!after.seats[target].out || kind==='eliminate');
    const from=value(before.seats[target],kind,seat),goal=value(after.seats[target],kind,seat);
    valid(Number.isInteger(from) && Number.isInteger(goal) && (kind==='pressure'?from>goal:goal>from));
    return {turn,kind,target,seat,from,goal,deck,opponent:seat===target?null:before.seats[target].name};
  };
  U.measureTurnTrial = (trial,seats,winner=-1) => {
    const {seat,target,kind,goal}=trial;
    const player=seats[seat],subject=seats[target];
    const actual=value(subject,kind,seat);
    const eliminated=seat!==target && subject.out;
    const won=winner===seat;
    const achieved=!player.out && (won || eliminated || (kind==='pressure'?actual<=goal:actual>=goal));
    return {actual,achieved,eliminated,won,lost:player.out};
  };
  U.turnTrialProgress=(game,trial)=>U.measureTurnTrial(trial,U.tableCompassSnapshot(game,null).seats,
    game.players.indexOf(game.winner));
})();
