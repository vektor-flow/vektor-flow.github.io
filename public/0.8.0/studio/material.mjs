// One parcel represents the ink of one unmatched native item. The graph
// of transfers is built once, then sampled in either direction without
// touching the reservoir until the endpoint is accepted.
export class Reservoir{
  free=[];
  next=0;
  plan(events){
    const from=this.free.slice(),to=from.slice(),transfers=[];
    const exits=events.filter(e=>e.out),entries=events.filter(e=>!e.out);
    let next=this.next;
    for(const exit of exits){
      const id=next++;
      to.push(id);transfers.push({id,exit});
    }
    for(const entry of entries){
      const id=to.pop()??next++;
      const transfer=transfers.find(p=>p.id===id);
      if(transfer)transfer.entry=entry;
      else transfers.push({id,entry,inlet:!from.includes(id)});
    }
    const resting=from.filter(id=>to.includes(id)).map(id=>({id}));
    return {parcels:[...resting,...transfers],commit:()=>{
      this.free=to;this.next=next;
    }};
  }
}
