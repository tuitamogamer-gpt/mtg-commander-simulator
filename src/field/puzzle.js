const picks=[...document.querySelectorAll('button[data-pick]')];
for(const pick of picks) pick.onclick=()=>{
  picks.forEach(n=>n.setAttribute('aria-pressed',String(n===pick)));
  document.getElementById('answer').textContent=pick.dataset.pick==='Cinder Glade'
    ? 'Cinder Glade enters tapped here. Which other land could pay for Sol Ring right away?'
    : 'That works. Tap '+pick.dataset.pick+' for Sol Ring, then use both colorless mana to cast Arcane Signet.';
};
