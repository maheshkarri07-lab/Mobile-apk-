const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('PM', {
  loadSync: () => ipcRenderer.sendSync('pm:load'),
  saveSync: (t) => ipcRenderer.sendSync('pm:save', t),
  info: () => ipcRenderer.sendSync('pm:info'),
  put: (sub, name, data) => ipcRenderer.invoke('pm:put', sub, name, data),
  backup: (t) => ipcRenderer.invoke('pm:backup', t),
  openRoot: (sub) => ipcRenderer.invoke('pm:open', sub),
  putMany: (list) => ipcRenderer.invoke('pm:putmany', list),
  pdf: (sub, name, html) => ipcRenderer.invoke('pm:pdf', sub, name, html),
  clear: (tops) => ipcRenderer.invoke('pm:clear', tops),
  excel: (name, sheets) => ipcRenderer.invoke('pm:excel', name, sheets),
  list: (sub) => ipcRenderer.invoke('pm:list', sub),
  listBackups: () => ipcRenderer.invoke('pm:listbackups'),
  readBackup: (sub, name) => ipcRenderer.invoke('pm:readbackup', sub, name),
  pickBackupFile: () => ipcRenderer.invoke('pm:pickbackupfile'),
  print: () => ipcRenderer.invoke('pm:print'),
  refocus: () => ipcRenderer.invoke('pm:refocus'),
  wa: (phone, text, file, opt) => ipcRenderer.invoke('pm:wa', phone, text, file, opt),
  copyAll: (snap) => ipcRenderer.invoke('pm:copyall', snap),
  pickRestore: () => ipcRenderer.invoke('pm:pickrestore'),
  restoreFiles: (from) => ipcRenderer.invoke('pm:restorefiles', from)
});
