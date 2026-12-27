/* Shared date and time helpers. Pure functions; no storage or network access. */
(function(){
 'use strict';
 const dateISO=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
 const todayISO=()=>dateISO(new Date());
 const formatDate=iso=>{const m=String(iso||'').match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);return m?`${m[3]}/${m[2]}/${m[1].slice(-2)}`:'';};
 const parseDisplayDate=value=>{const raw=String(value||'').trim();if(/^\\d{4}-\\d{2}-\\d{2}$/.test(raw)){const [year,month,day]=raw.split('-').map(Number);const d=new Date(year,month-1,day);return d.getFullYear()===year&&d.getMonth()===month-1&&d.getDate()===day?raw:'';}const m=raw.match(/^(\\d{1,2})[\\/.-](\\d{1,2})[\\/.-](\\d{2}|\\d{4})$/);if(!m)return '';const day=Number(m[1]),month=Number(m[2]);let year=Number(m[3]);if(m[3].length===2)year+=year>=70?1900:2000;const d=new Date(year,month-1,day);return d.getFullYear()===year&&d.getMonth()===month-1&&d.getDate()===day?dateISO(d):'';};
 const validClock=value=>/^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(String(value||''));
 const shiftDate=n=>{const d=new Date();d.setDate(d.getDate()+n);return dateISO(d);};
 Object.defineProperty(window,'TaskspaceDate',{value:Object.freeze({todayISO,dateISO,formatDate,parseDisplayDate,validClock,shiftDate}),writable:false,configurable:false});
})();