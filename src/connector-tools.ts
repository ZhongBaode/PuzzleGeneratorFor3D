import { connectorProfiles, customDefaults, deformProfile, flattenProfile, getProfiles, profilePath, validateCustomProfiles, type ConnectorProfile, type CustomConnector } from './connector-profiles';
import { isSimple, seededRandom } from './geometry';
import type { Settings } from './settings';
import { escapeXml } from './svg';

const libraryKey='puzzle-foundry-custom-connectors-v1';
function readLibrary():CustomConnector[]{try{return validateCustomProfiles(JSON.parse(localStorage.getItem(libraryKey)||'[]'));}catch{return [];}}
function svgSample(profile:ConnectorProfile,depth:number) {
  const f=flattenProfile(profile,.001),points=f.points.map(([x,y])=>[x*depth,-y*depth]);
  const half=Math.max(9,depth*2),height=Math.max(7,depth*1.4),head=f.points.filter(p=>p[1]>=.35);
  const width=(Math.max(...head.map(p=>p[0]))-Math.min(...head.map(p=>p[0])))*depth;
  return `<svg class="single-connector" viewBox="${-half} ${-height} ${half*2} ${height+3}" role="img" aria-label="Single connector millimeter preview"><defs><pattern id="connector-grid-${escapeXml(profile.id)}" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#dce3d6" stroke-width=".025"/></pattern></defs><rect x="${-half}" y="${-height}" width="${2*half}" height="${height+3}" fill="url(#connector-grid-${escapeXml(profile.id)})"/><path d="${points.map(([x,y],i)=>`${i?'L':'M'}${x} ${y}`).join(' ')}" fill="none" stroke="#294d37" stroke-width=".10"/><path d="M${-half} 0H${half}" stroke="#89968b" stroke-width=".04" stroke-dasharray=".3 .2"/></svg><p class="hint">1 mm grid · depth ${depth.toFixed(2)} mm · head width ${width.toFixed(2)} mm</p>`;
}
export function variantCard(p:ConnectorProfile,s:Settings) {
  return `<figure><label><input type="checkbox" data-variant="${p.id}" ${s.disabledVariants.includes(p.id)?'':'checked'} aria-label="Enable ${escapeXml(p.name)}"><span>${escapeXml(p.name.split(' · ').at(-1)!)}</span></label><svg viewBox="-1.7 -1.35 3.4 1.6" role="img" aria-label="${escapeXml(p.name)}"><path d="${profilePath(p)}" transform="scale(1 -1)" fill="none" stroke="currentColor" stroke-width=".045"/></svg><button type="button" class="text-button" data-edit-profile="${p.id}">Edit</button></figure>`;
}

export function mountConnectorTools(host:HTMLElement,getSettings:()=>Settings,onUpdate:(s:Settings,regenerate:boolean)=>void) {
  let selected=getSettings().connectorPreviewId,depth=getSettings().connectorPreviewDepth,library=readLibrary(),neckSample=0;
  host.innerHTML=`<details open class="connector-sample"><summary>Single connector · before regeneration</summary><label class="field"><span>Preview variant</span><select id="sample-profile"></select></label><label class="field"><span>Preview depth (mm)</span><input id="sample-depth" type="number" min="0.5" max="100" step="0.1" value="4"></label><input id="sample-depth-slider" type="range" min="0.5" max="100" step="0.1" value="4" aria-label="Preview depth slider"><div id="connector-sample-drawing"></div><button type="button" id="apply-sample-size" class="secondary">Use this depth for puzzle</button><p class="hint">This preview does not regenerate the board. Real edges may limit the final size.</p></details><button type="button" id="add-custom-profile" class="secondary">Add custom connector</button><label class="field"><span>Saved custom library</span><select id="custom-profile-library"></select></label><div class="two-col"><button type="button" id="use-library-profile" class="secondary">Use saved profile</button><button type="button" id="edit-library-profile" class="secondary">Edit saved profile</button></div><div id="custom-variant-gallery" class="connector-gallery"></div><p id="connector-tools-message" class="hint" role="status"></p>`;
  const $=<T extends HTMLElement=HTMLElement>(id:string)=>host.querySelector<T>(`#${id}`)!;
  const resetDepth=document.createElement('button');resetDepth.id='reset-sample-depth';resetDepth.className='secondary';resetDepth.textContent='Reset preview depth';resetDepth.onclick=()=>onUpdate({...getSettings(),connectorPreviewDepth:4},false);$('sample-depth-slider').after(resetDepth);
  const randomNeck=document.createElement('button');randomNeck.id='sample-random-neck';randomNeck.className='secondary';randomNeck.textContent='Another neck sample';randomNeck.onclick=()=>{neckSample++;sample();};resetDepth.after(randomNeck);
  function sample(){
    const s=getSettings();let p=getProfiles(s).find(p=>p.id===selected)||connectorProfiles[0],note='';
    randomNeck.hidden=!s.randomNecks;
    if(s.randomNecks&&[s.neckWidthMin,s.neckWidthMax,s.neckHeightMin,s.neckHeightMax,s.neckRadiusMin,s.neckRadiusMax].every(Number.isFinite)){
      const random=seededRandom(`${s.seed}:sample-neck:${neckSample}`),width=s.neckWidthMin+random()*(s.neckWidthMax-s.neckWidthMin),height=s.neckHeightMin+random()*(s.neckHeightMax-s.neckHeightMin),radius=s.neckRadiusMin+random()*(s.neckRadiusMax-s.neckRadiusMin);
      p=deformProfile(p,{...customDefaults,neckWidth:width,neckHeight:height,neckRoundness:radius});note=`<p class="hint">Illustrative neck: width ${width.toFixed(2)}× · height ${height.toFixed(2)}× · roundness ${radius.toFixed(2)}×</p>`;
    }
    if(Number.isFinite(depth)&&depth>=.5&&depth<=100)$('connector-sample-drawing').innerHTML=svgSample(p,depth)+note;
  }
  $('sample-profile').addEventListener('change',()=>{selected=($('sample-profile') as HTMLSelectElement).value;onUpdate({...getSettings(),connectorPreviewId:selected},false);});
  $('sample-depth').addEventListener('input',()=>{depth=($('sample-depth') as HTMLInputElement).valueAsNumber;if(Number.isFinite(depth)&&depth>=.5&&depth<=100)onUpdate({...getSettings(),connectorPreviewDepth:depth},false);});
  $('sample-depth-slider').addEventListener('input',()=>{depth=($('sample-depth-slider') as HTMLInputElement).valueAsNumber;onUpdate({...getSettings(),connectorPreviewDepth:depth},false);});
  $('apply-sample-size').onclick=()=>{if(Number.isFinite(depth)&&depth>=.5&&depth<=100)onUpdate({...getSettings(),tabSize:depth,randomTabs:false},true);};
  const enable=(s:Settings,c:CustomConnector):Settings=>{
    const disabled=s.disabledVariants.filter(id=>id!==c.id),custom=[...s.customProfiles.filter(p=>p.id!==c.id),c];
    const family=connectorProfiles.find(p=>p.id===c.baseId)!.family;
    return {...s,customProfiles:custom,disabledVariants:disabled,connectorPreviewId:c.id,...(family==='long'?{knobLong:true,weightLong:s.weightLong||1}:family==='round'?{knobRound:true,weightRound:s.weightRound||1}:{knobComma:true,weightComma:s.weightComma||1})};
  };
  function openEditor(id?:string) {
    const s=getSettings(),existing=s.customProfiles.find(p=>p.id===id)||library.find(p=>p.id===id);
    const baseId=existing?.baseId||(connectorProfiles.some(p=>p.id===id)?id!:connectorProfiles.some(p=>p.id===selected)?selected:'long-smooth');
    let draft:CustomConnector=existing?{...existing}:{id:`custom-${crypto.randomUUID()}`,name:'My custom connector',baseId,...customDefaults};
    const dialog=document.createElement('dialog');dialog.className='connector-editor';
    const params=[['width','Head/body width',80,120],['offset','Base offset',-15,15],['neckWidth','Neck width',70,130],['neckHeight','Neck height',75,125],['neckRoundness','Neck roundness',65,135]] as const;
    dialog.innerHTML=`<div class="dialog-header"><h2>${existing?'Edit':'Add'} custom connector</h2><button type="button" id="profile-editor-close" class="quiet" aria-label="Close connector editor">×</button></div><p>Start from a variant and adjust its shape. The preview updates without puzzle regeneration.</p><div class="profile-editor-grid"><div><label class="field"><span>Name</span><input id="custom-profile-name" maxlength="80"></label><label class="field"><span>Base variant</span><select id="custom-profile-base">${connectorProfiles.map(p=>`<option value="${p.id}">${escapeXml(p.name)}</option>`).join('')}</select></label>${params.map(([key,label,min,max])=>`<div class="field numeric-field"><label for="custom-${key}">${label} <small>%</small></label><div class="numeric-input"><input id="custom-${key}" data-custom="${key}" type="number" min="${min}" max="${max}" step="1"><button type="button" data-custom-reset="${key}" aria-label="Reset custom ${label}">↺</button></div><input type="range" data-custom-slider="${key}" min="${min}" max="${max}" step="1" aria-label="Custom ${label} slider"></div>`).join('')}</div><div><div id="custom-profile-preview"></div><p class="hint">Base offset is intentionally limited to ±15% of depth. Final puzzle generation checks necks, fit and neighboring edges.</p></div></div><p id="custom-profile-error" role="alert" class="hint"></p><div class="iw-actions"><button type="button" id="save-custom-profile" class="primary">Save & use connector</button>${existing?'<button type="button" id="delete-custom-profile" class="secondary">Delete custom connector</button>':''}</div>`;
    document.body.append(dialog);
    const q=<T extends HTMLElement=HTMLElement>(id:string)=>dialog.querySelector<T>(`#${id}`)!;
    (q('custom-profile-name') as HTMLInputElement).value=draft.name;(q('custom-profile-base') as HTMLSelectElement).value=draft.baseId;
    function draw(){
      try {
        const c=validateCustomProfiles([draft])[0],profile=getProfiles({...getSettings(),customProfiles:[c]}).at(-1)!;
        if(!isSimple(flattenProfile(profile,.001).points))throw new Error('These adjustments cross the connector outline. Reduce the offset or neck changes.');
        q('custom-profile-preview').innerHTML=svgSample(profile,Number.isFinite(depth)?depth:4);q('custom-profile-error').textContent='';(q('save-custom-profile') as HTMLButtonElement).disabled=false;
      }catch(e){q('custom-profile-error').textContent=(e as Error).message;(q('save-custom-profile') as HTMLButtonElement).disabled=true;}
    }
    function sync(){for(const [key] of params){(q(`custom-${key}`) as HTMLInputElement).value=String(Math.round(draft[key]*100));(dialog.querySelector(`[data-custom-slider="${key}"]`) as HTMLInputElement).value=String(draft[key]*100);}draw();}
    dialog.addEventListener('input',e=>{const target=e.target as HTMLInputElement,key=target.dataset.custom||target.dataset.customSlider;
      if(key){(draft as unknown as Record<string,unknown>)[key]=target.valueAsNumber/100;const other=target.dataset.custom?dialog.querySelector(`[data-custom-slider="${key}"]`):q(`custom-${key}`);(other as HTMLInputElement).value=target.value;}
      else if(target.id==='custom-profile-name')draft.name=target.value;
      else if(target.id==='custom-profile-base')draft.baseId=target.value;
      draw();
    });
    dialog.addEventListener('click',e=>{const key=(e.target as HTMLElement).dataset.customReset;if(key){(draft as unknown as Record<string,unknown>)[key]=customDefaults[key as keyof typeof customDefaults];sync();}});
    q('profile-editor-close').onclick=()=>dialog.close();
    q('save-custom-profile').onclick=()=>{
      try{draft=validateCustomProfiles([draft])[0];const next=validateCustomProfiles([...library.filter(c=>c.id!==draft.id),draft]);localStorage.setItem(libraryKey,JSON.stringify(next));library=next;
        let updated=enable(getSettings(),draft);
        if(!existing&&id&&connectorProfiles.some(p=>p.id===id))updated={...updated,disabledVariants:[...updated.disabledVariants,id]};
        onUpdate(updated,true);selected=draft.id;dialog.close();refresh();$('connector-tools-message').textContent='Custom connector saved in this browser and this puzzle’s settings.';
      }catch(e){q('custom-profile-error').textContent=(e as Error).message;}
    };
    if(existing)q('delete-custom-profile').onclick=()=>{try{library=library.filter(c=>c.id!==existing.id);localStorage.setItem(libraryKey,JSON.stringify(library));onUpdate({...getSettings(),customProfiles:getSettings().customProfiles.filter(c=>c.id!==existing.id),disabledVariants:getSettings().disabledVariants.filter(v=>v!==existing.id)},true);dialog.close();refresh();}catch(e){q('custom-profile-error').textContent=(e as Error).message;}};
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});sync();dialog.showModal();
  }
  $('add-custom-profile').onclick=()=>openEditor();
  $('edit-library-profile').onclick=()=>{const id=($('custom-profile-library') as HTMLSelectElement).value;if(id)openEditor(id);};
  $('use-library-profile').onclick=()=>{const p=library.find(c=>c.id===($('custom-profile-library') as HTMLSelectElement).value);if(p){onUpdate(enable(getSettings(),p),true);refresh();}};
  const parent=host.closest('#variation-controls')!;
  parent.addEventListener('change',e=>{const input=e.target as HTMLInputElement,id=input.dataset.variant;if(!id)return;const disabled=new Set(getSettings().disabledVariants);if(input.checked)disabled.delete(id);else disabled.add(id);onUpdate({...getSettings(),disabledVariants:[...disabled]},true);});
  parent.addEventListener('click',e=>{const id=(e.target as HTMLElement).closest<HTMLElement>('[data-edit-profile]')?.dataset.editProfile;if(id)openEditor(id);});
  function refresh(){
    const s=getSettings(),profiles=getProfiles(s),select=$('sample-profile') as HTMLSelectElement;
    selected=s.connectorPreviewId;depth=s.connectorPreviewDepth;($('sample-depth') as HTMLInputElement).value=String(depth);($('sample-depth-slider') as HTMLInputElement).value=String(depth);
    if(!profiles.some(p=>p.id===selected))selected=profiles[0].id;
    select.innerHTML=profiles.map(p=>`<option value="${p.id}">${escapeXml(p.name)}</option>`).join('');select.value=selected;
    for(const f of ['long','round','comma']){const gallery=parent.querySelector<HTMLElement>(`[data-knob-gallery="${f}"]`);if(gallery)gallery.innerHTML=profiles.filter(p=>p.family===f&&!p.id.startsWith('custom-')).map(p=>variantCard(p,s)).join('');}
    $('custom-variant-gallery').innerHTML=profiles.filter(p=>p.id.startsWith('custom-')).map(p=>variantCard(p,s)).join('');
    const old=($('custom-profile-library') as HTMLSelectElement).value;($('custom-profile-library') as HTMLSelectElement).innerHTML=library.map(c=>`<option value="${c.id}">${escapeXml(c.name)}</option>`).join('');if(library.some(c=>c.id===old))($('custom-profile-library') as HTMLSelectElement).value=old;
    $('custom-profile-library').closest<HTMLElement>('.field')!.hidden=!library.length;
    $('use-library-profile').parentElement!.hidden=!library.length;sample();
  }
  refresh();return {refresh};
}
