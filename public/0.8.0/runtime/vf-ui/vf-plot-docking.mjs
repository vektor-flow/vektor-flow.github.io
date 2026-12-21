// No access to camera, history, animation, native data or capture.
const positions=['auto','top','bottom','left','right'];
export const coordinatePlacementForDock=Object.freeze({top:Object.freeze({edge:'right',align:'bottom'}),bottom:Object.freeze({edge:'right',align:'top'}),left:Object.freeze({edge:'top',align:'right'}),right:Object.freeze({edge:'top',align:'left'})});
export const coordinateCornerForDock=Object.freeze({top:'bottom-right',bottom:'top-right',left:'top-right',right:'top-left'});
export function createPlotDocking({position='auto',inset=true,phone=false,onChange=()=>{}}={}) {
 let selected,inside,isPhone=Boolean(phone);
 const valid=p=>{if(!positions.includes(p))throw TypeError('toolbarPosition must be auto|top|bottom|left|right');return p;};
 const boolean=v=>{if(typeof v!=='boolean')throw TypeError('inset must be boolean');return v;};
 selected=valid(position);inside=boolean(inset);
 const snapshot=()=>Object.freeze({position:selected,dock:selected==='auto'?(isPhone?'bottom':'top'):selected,inset:inside,
  coordinateCorner:coordinateCornerForDock[selected==='auto'?(isPhone?'bottom':'top'):selected],coordinatePlacement:coordinatePlacementForDock[selected==='auto'?(isPhone?'bottom':'top'):selected]});
 const changed=()=>{const s=snapshot();onChange(s);return s;};
 return Object.freeze({snapshot,setToolbarPosition(p){selected=valid(p);return changed();},setInset(v){inside=boolean(v);return changed();},
  setPhone(v){isPhone=Boolean(v);return changed();},resetToAuto(){selected='auto';return changed();},
  nearestEdge([x,y],rect){if(![x,y,rect.left,rect.top,rect.width,rect.height].every(Number.isFinite)||rect.width<=0||rect.height<=0)throw TypeError('finite frame rectangle required');
   const px=Math.max(0,Math.min(rect.width,x-rect.left)),py=Math.max(0,Math.min(rect.height,y-rect.top));
   return [['top',py],['bottom',rect.height-py],['left',px],['right',rect.width-px]].sort((a,b)=>a[1]-b[1])[0][0];}
 });
}
const isVertical = edge => edge === 'left' || edge === 'right';
const clamp = (value, max) => Math.max(0, Math.min(value, max));

export function bindPlotToolbarDrag({ toolbar, frame, docking, onPreview = () => {}, onGrab = () => {}, snapToEdge = false }) {
  let drag;
  let suppressClick = false;
  const listeners = new AbortController();
  function listen(type, handler, capture = false) {
    toolbar.addEventListener(type, handler, { capture, signal: listeners.signal });
  }

  function finish(commit = false) {
    if (!drag) return;
    const finished = drag;
    drag = undefined;
    if (finished.target.hasPointerCapture(finished.id)) finished.target.releasePointerCapture(finished.id);
    if (!finished.active) return;
    delete toolbar.dataset.dragging;
    delete frame.dataset.toolbarDragOrientation;
    delete frame.dataset.toolbarDragSide;
    toolbar.style.removeProperty('--vf-drag-left');
    toolbar.style.removeProperty('--vf-drag-top');
    onPreview(null);
    if (commit) {
      if (snapToEdge && finished.edge) {
        delete toolbar.dataset.placement;
        delete frame.dataset.toolbarOrientation;
        delete frame.dataset.toolbarSide;
        docking.setToolbarPosition(finished.edge);
      } else if (finished.inset) {
        frame.dataset.toolbarOrientation = finished.vertical ? 'vertical' : 'horizontal';
        if (snapToEdge) frame.dataset.toolbarSide = finished.side;
        toolbar.dataset.placement = 'floating';
        toolbar.dataset.menuSide = finished.x > 50 ? 'left' : 'right';
        toolbar.style.setProperty('--vf-placement-x', finished.x + '%');
        toolbar.style.setProperty('--vf-placement-y', finished.y + '%');
      } else if (finished.edge) {
        docking.setToolbarPosition(finished.edge);
      }
    }
    onGrab(false);
  }

  listen('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    suppressClick = false;
    if (event.target.closest('input, select, textarea, a, [role=menu]')) return;
    const rect = toolbar.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const state = docking.snapshot();
    const target = event.target.closest("button") || toolbar;
    event.preventDefault();
    target.setPointerCapture(event.pointerId);
    drag = {
      target,
      inset: state.inset,
      side: frame.dataset.toolbarSide ?? state.dock,
      margin: snapToEdge ? parseFloat(getComputedStyle(frame).getPropertyValue('--vf-plot-inset')) || 0 : 0,
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      previousX: event.clientX,
      previousY: event.clientY,
      along: clamp((event.clientX - rect.left) / rect.width, 1),
      across: clamp((event.clientY - rect.top) / rect.height, 1),
      vertical: frame.dataset.toolbarOrientation ? frame.dataset.toolbarOrientation === 'vertical' : isVertical(state.dock)
    };
    if (drag.vertical) [drag.along, drag.across] = [drag.across, drag.along];
  });

  listen('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const { clientX: x, clientY: y } = event;
    if (!drag.active) {
      if (Math.hypot(x - drag.startX, y - drag.startY) < 5) return;
      drag.active = true;
      suppressClick = true;
      toolbar.dataset.dragging = '';
      onGrab(true);
    }
    event.preventDefault();
    event.stopPropagation();
    const bounds = frame.getBoundingClientRect();
    const width = frame.clientWidth;
    const height = frame.clientHeight;
    const px = x - bounds.left - frame.clientLeft;
    const py = y - bounds.top - frame.clientTop;
    const dx = x - drag.previousX;
    const dy = y - drag.previousY;
    drag.previousX = x;
    drag.previousY = y;

    const measure = () => {
      frame.dataset.toolbarDragOrientation = drag.vertical ? 'vertical' : 'horizontal';
      const rect = toolbar.getBoundingClientRect();
      return {
        width: rect.width, height: rect.height,
        left: px - rect.width * (drag.vertical ? drag.across : drag.along),
        top: py - rect.height * (drag.vertical ? drag.along : drag.across)
      };
    };
    let box = measure();
    // The measured toolbar footprint reaches the wall. The pointer remains
    // at the same fraction along the toolbar when its controls reflow.
    const contacts = [
      ['left', dx < 0 && px <= 24 + drag.margin, box.left - drag.margin],
      ['right', dx > 0 && width - px <= 24 + drag.margin, width - box.left - box.width - drag.margin],
      ['top', dy < 0 && py <= 24 + drag.margin, box.top - drag.margin],
      ['bottom', dy > 0 && height - py <= 24 + drag.margin, height - box.top - box.height - drag.margin]
    ];
    const edge = contacts.filter(([name, toward, distance]) =>
      toward && distance <= 0 && (drag.inset && !snapToEdge
        ? isVertical(name) !== drag.vertical
        : !drag.edge || isVertical(name) !== isVertical(drag.edge)))
      .sort((a, b) => a[2] - b[2])[0]?.[0];
    if (edge) {
      if (!drag.inset || snapToEdge) {
        drag.edge = edge;
        drag.snapX = px;
        drag.snapY = py;
      }
      drag.side = edge;
      drag.vertical = isVertical(edge);
      box = measure();
    } else if (drag.edge) {
      const distances = {
        left: px - drag.snapX, right: drag.snapX - px,
        top: py - drag.snapY, bottom: drag.snapY - py
      };
      if (distances[drag.edge] > 12) drag.edge = undefined;
    }

    const maxX = Math.max(0, width - box.width);
    const maxY = Math.max(0, height - box.height);
    const marginX = Math.min(drag.margin, maxX / 2);
    const marginY = Math.min(drag.margin, maxY / 2);
    const left = drag.edge === 'left' ? marginX : drag.edge === 'right' ? maxX - marginX
      : marginX + clamp(box.left - marginX, maxX - 2 * marginX);
    const top = drag.edge === 'top' ? marginY : drag.edge === 'bottom' ? maxY - marginY
      : marginY + clamp(box.top - marginY, maxY - 2 * marginY);
    if (snapToEdge) frame.dataset.toolbarDragSide = drag.side;
    drag.x = maxX ? left / maxX * 100 : 0;
    drag.y = maxY ? top / maxY * 100 : 0;
    toolbar.style.setProperty('--vf-drag-left', left + 'px');
    toolbar.style.setProperty('--vf-drag-top', top + 'px');
    onPreview(drag.edge || null);
  });

  listen('pointerup', event => {
    if (event.pointerId === drag?.id) finish(true);
  });
  listen('pointercancel', () => finish());
  listen('lostpointercapture', event => {
    if (event.target === drag?.target && event.pointerId === drag.id) finish();
  });
  listen('click', event => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  listen('keydown', event => {
    if (event.key === 'Escape' && drag) {
      event.preventDefault();
      event.stopPropagation();
      finish();
      return;
    }
    if (event.target !== toolbar) return;
    const edge = { ArrowUp: 'top', ArrowDown: 'bottom', ArrowLeft: 'left', ArrowRight: 'right' }[event.key];
    if (!edge && event.key !== 'Home') return;
    event.preventDefault();
    event.stopPropagation();
    finish();
    delete toolbar.dataset.placement;
    delete toolbar.dataset.menuSide;
    delete frame.dataset.toolbarOrientation;
    delete frame.dataset.toolbarSide;
    if (edge) docking.setToolbarPosition(edge);
    else docking.resetToAuto();
  });
  return Object.freeze({
    cancel: () => finish(),
    close() {
      finish();
      delete frame.dataset.toolbarOrientation;
      listeners.abort();
    }
  });
}

/** HOST-verifiable rectangle contract, also used by browser acceptance. Inputs
 * are actual client box and measured toolbar size, never a guessed bar height.
 */
export function plotFrameRect({left=0,top=0,width,height,toolbarWidth=0,toolbarHeight=0,dock,inset=true}) {
 if(![left,top,width,height,toolbarWidth,toolbarHeight].every(Number.isFinite)||width<=0||height<=0||toolbarWidth<0||toolbarHeight<0||!['top','bottom','left','right'].includes(dock)||typeof inset!=='boolean')throw TypeError('invalid measured plot layout');
 const rect={left,top,width,height};if(!inset){if(dock==='top'){rect.top+=toolbarHeight;rect.height-=toolbarHeight;}if(dock==='bottom')rect.height-=toolbarHeight;
  if(dock==='left'){rect.left+=toolbarWidth;rect.width-=toolbarWidth;}if(dock==='right')rect.width-=toolbarWidth;}
 if(rect.width<=0||rect.height<=0)throw RangeError('toolbar consumes plot client area');return Object.freeze(rect);
}
export function inspectPlotLayout(host,plotFrame,toolbar,state,{tolerance=1}={}) {
 const h=host.getBoundingClientRect(),p=plotFrame.getBoundingClientRect(),t=toolbar?.getBoundingClientRect();
 const expected=plotFrameRect({left:h.left+(host.clientLeft??0),top:h.top+(host.clientTop??0),width:host.clientWidth??h.width,height:host.clientHeight??h.height,
  toolbarWidth:t?.width??0,toolbarHeight:t?.height??0,...state});
 const equal=['left','top','width','height'].every(k=>Math.abs(p[k]-expected[k])<=tolerance);
 return Object.freeze({expected,actual:{left:p.left,top:p.top,width:p.width,height:p.height},toolbar:t&&{left:t.left,top:t.top,width:t.width,height:t.height},equal,state});
}
