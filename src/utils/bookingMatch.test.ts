import {describe,expect,it} from 'vitest'
import {matchBookingTargets,normalizeBookingSearch} from './bookingMatch'
import type {BookingTarget,BookingKind} from './bookings'
const place=(id:string,name:string,extra:Partial<BookingTarget>={}):BookingTarget=>({kind:'place',id,name,label:'Ort: '+name,...extra})
const flight=(id:string,date:string):BookingTarget=>({kind:'connection',id,label:'Flug '+date,bookingKind:'flight',origin:'Frankfurt Flughafen FRA',destination:'London Heathrow LHR',connectionNumber:'BA 903',date})
const train:BookingTarget={kind:'connection',id:'train',label:'Zug Koblenz → Frankfurt',bookingKind:'train',origin:'Koblenz Hbf',destination:'Frankfurt Flughafen',date:'2027-01-01'}
function find(title:string,targets:BookingTarget[],extra:{provider?:string;date?:string|null;kind?:BookingKind|null}={}){
  return matchBookingTargets({title,provider:extra.provider||'',date:extra.date||null,kind:extra.kind||null},targets)
}
describe('booking assignment suggestions',()=>{
  it('matches an exact known place, without generic ticket words',()=>{
    const museum=place('museum','Tower of London',{bookingKind:'activity'})
    expect(find('Tower of London Tickets',[museum,place('other','British Museum')]).automatic).toEqual(museum)
    expect(find('Tickets',[museum]).automatic).toBeNull()
    expect(find('Hotel',[place('hotel','Hotel')]).suggestions).toEqual([])
    expect(find('Museum Ticket',[place('generic','Museum')]).automatic).toBeNull()
  })
  it('normalizes punctuation and diacritics without substring matching',()=>{
    expect(normalizeBookingSearch('Köln – Straße!')).toBe('koln strasse')
    expect(find('Kölner Dom Ticket',[place('cathedral','Kölner Dom')]).automatic?.id).toBe('cathedral')
    expect(find('Barbecue',[place('bar','Bar')]).suggestions).toEqual([])
  })
  it('uses the provider only with meaningful title overlap',()=>{
    const hotel=place('hotel','Premier Inn Paddington',{bookingKind:'hotel'})
    expect(find('Paddington Unterkunft',[hotel],{provider:'Premier Inn'}).automatic?.id).toBe('hotel')
    expect(find('Ticket',[hotel],{provider:'Premier Inn Paddington'}).automatic).toBeNull()
    expect(find('London',[hotel],{provider:'Premier Inn'}).automatic).toBeNull()
    expect(find('Paddington Unterkunft',[hotel,place('other','Premier Inn Paddington Basin')],{provider:'Premier Inn'}).automatic).toBeNull()
  })
  it('never decides between several convincing hotels',()=>{
    const one=place('one','Premier Inn London Paddington',{bookingKind:'hotel'})
    const two=place('two','Premier Inn Paddington Basin',{bookingKind:'hotel'})
    const result=find('Premier Inn Paddington',[one,two])
    expect(result.automatic).toBeNull()
    expect(result.suggestions.map(x=>x.target.id).sort()).toEqual(['one','two'])
    expect(find('Premier Inn',[one,two]).automatic).toBeNull()
  })
  it('uses connection numbers and disambiguates by local trip date',()=>{
    const flights=[flight('a','2027-01-01'),flight('b','2027-01-05')]
    expect(find('British Airways BA903',flights).automatic).toBeNull()
    expect(find('British Airways BA-903',flights,{date:'2027-01-05'}).automatic?.id).toBe('b')
    expect(find('BA9030',flights).suggestions).toEqual([])
    expect(find('BA903',flights,{date:'2027-01-02'}).suggestions).toEqual([])
  })
  it('recognizes two distinct endpoints in the correct direction',()=>{
    expect(find('ICE Koblenz Frankfurt',[train]).automatic?.id).toBe('train')
    expect(find('ICE Frankfurt Koblenz',[train]).automatic).toBeNull()
    expect(find('ICE Koblenz',[train]).suggestions).toEqual([])
    expect(find('ICE Koblenz Frankfurt',[train],{kind:'flight'}).suggestions).toEqual([])
    expect(find('Train London Paddington',[{...train,origin:'London Heathrow',destination:'London Paddington'}]).suggestions).toEqual([])
  })
  it('considers hotel stay ranges and explicit booking types',()=>{
    const hotel=place('hotel','Premier Inn Paddington',{bookingKind:'hotel',date:'2027-01-01',dateEnd:'2027-01-05'})
    expect(find('Premier Inn Paddington',[hotel],{date:'2027-01-03'}).automatic?.id).toBe('hotel')
    expect(find('Premier Inn Paddington',[hotel],{date:'2027-01-07'}).automatic).toBeNull()
    expect(find('Premier Inn Paddington',[hotel],{kind:'event'}).automatic).toBeNull()
    expect(find('Tower of London',[place('tower','Tower of London',{bookingKind:'activity'})],{kind:'event'}).automatic?.id).toBe('tower')
  })
})

describe('transport provider and date matching',()=>{
  const express:BookingTarget={kind:'connection',id:'express',label:'Verbindung: London Heathrow → Paddington',bookingKind:'train',origin:'London Heathrow Airport Terminal 5 (LHR)',destination:'London Paddington Station',date:'2027-01-01'}
  const other:BookingTarget={...express,id:'other',origin:'Koblenz Hbf',destination:'Frankfurt Flughafen'}
  it('recognizes the Heathrow Express route by name and local date without a stored number',()=>{
    expect(find('Heathrow Express',[express,other],{provider:'Heathrow Express',kind:'train',date:'2027-01-01'}).automatic?.id).toBe('express')
    expect(find('Heathrow Express',[{...express,origin:'LHR T5'}],{date:'2027-01-01'}).automatic?.id).toBe('express')
    expect(find('Heathrow Express',[{...express,origin:'London Paddington',destination:'LHR'}],{date:'2027-01-01'}).automatic?.id).toBe('express')
    expect(find('Heathrow Express',[{...express,date:'2027-01-05'}],{date:'2027-01-01',kind:'train'}).automatic).toBeNull()
  })
  it('does not silently choose between two same-day Heathrow Express candidates',()=>{
    const result=find('Heathrow Express',[express,{...express,id:'return',origin:'Paddington',destination:'LHR'}],{date:'2027-01-01',kind:'train'})
    expect(result.automatic).toBeNull()
    expect(result.suggestions).toHaveLength(2)
  })
  it('matches a distinctive stored named connection identifier',()=>{
    expect(find('Gatwick Express Ticket',[{...other,connectionNumber:'Gatwick Express'}],{kind:'train'}).automatic?.id).toBe('other')
    expect(find('Train Ticket',[{...other,connectionNumber:'Train'}],{kind:'train'}).automatic).toBeNull()
  })
  it('lists plausible connections on the same day and of the same kind without guessing',()=>{
    const result=find('Heathrow Express',[other,{...other,id:'flight',bookingKind:'flight'},{...other,id:'later',date:'2027-01-05'}],{kind:'train',date:'2027-01-01',provider:'Heathrow Express'})
    expect(result.automatic).toBeNull()
    expect(result.suggestions.map(x=>x.target.id)).toEqual(['other'])
    expect(find('Heathrow Express',[{...express,destination:'Reading'}],{kind:'train',date:'2027-01-01'}).automatic).toBeNull()
  })
})
