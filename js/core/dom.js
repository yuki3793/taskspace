/* Shared DOM primitives for the classic-script application. */
(function(){
 'use strict';
 const one=(selector,root=document)=>root.querySelector(selector);
 const all=(selector,root=document)=>Array.from(root.querySelectorAll(selector));
 Object.defineProperty(window,'TaskspaceDOM',{value:Object.freeze({one,all}),writable:false,configurable:false});
})();