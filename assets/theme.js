// светлая или тёмная тема — до отрисовки страницы, чтобы не мигало
try{var t=localStorage.getItem('kp.theme');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';var d=document.documentElement;d.dataset.theme=t}catch(e){}
