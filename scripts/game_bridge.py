"""CS2/HLAE console bridge for the exact CS2 window started by this plugin."""
import sys, os, time, json, argparse, ctypes
from ctypes import wintypes as wt
from ctypes import wintypes
u=ctypes.windll.user32
u.PostMessageW.argtypes=[wt.HWND,wt.UINT,wt.WPARAM,wt.LPARAM]; u.PostMessageW.restype=wt.BOOL
u.MapVirtualKeyW.argtypes=[wt.UINT,wt.UINT]; u.MapVirtualKeyW.restype=wt.UINT
u.VkKeyScanW.argtypes=[wt.WCHAR]; u.VkKeyScanW.restype=ctypes.c_short
u.GetWindowTextLengthW.argtypes=[wt.HWND]; u.GetWindowTextW.argtypes=[wt.HWND,wt.LPWSTR,ctypes.c_int]
u.GetWindowThreadProcessId.argtypes=[wt.HWND,ctypes.POINTER(wt.DWORD)]; u.GetWindowThreadProcessId.restype=wt.DWORD
u.IsWindowVisible.argtypes=[wt.HWND]
k=ctypes.windll.kernel32
u.OpenClipboard.argtypes=[wt.HWND]; u.OpenClipboard.restype=wt.BOOL
u.CloseClipboard.restype=wt.BOOL
u.EmptyClipboard.restype=wt.BOOL
u.IsClipboardFormatAvailable.argtypes=[wt.UINT]; u.IsClipboardFormatAvailable.restype=wt.BOOL
u.GetClipboardData.argtypes=[wt.UINT]; u.GetClipboardData.restype=wt.HANDLE
u.SetClipboardData.argtypes=[wt.UINT,wt.HANDLE]; u.SetClipboardData.restype=wt.HANDLE
u.GetForegroundWindow.restype=wt.HWND
u.SetForegroundWindow.argtypes=[wt.HWND]; u.SetForegroundWindow.restype=wt.BOOL
u.ShowWindow.argtypes=[wt.HWND,ctypes.c_int]; u.ShowWindow.restype=wt.BOOL
u.IsIconic.argtypes=[wt.HWND]; u.IsIconic.restype=wt.BOOL
u.keybd_event.argtypes=[wt.BYTE,wt.BYTE,wt.DWORD,ctypes.c_size_t]
u.AttachThreadInput.argtypes=[wt.DWORD,wt.DWORD,wt.BOOL]; u.AttachThreadInput.restype=wt.BOOL
u.BringWindowToTop.argtypes=[wt.HWND]; u.BringWindowToTop.restype=wt.BOOL
k.GetCurrentThreadId.restype=wt.DWORD
k.GlobalAlloc.argtypes=[wt.UINT,ctypes.c_size_t]; k.GlobalAlloc.restype=wt.HGLOBAL
k.GlobalLock.argtypes=[wt.HGLOBAL]; k.GlobalLock.restype=ctypes.c_void_p
k.GlobalUnlock.argtypes=[wt.HGLOBAL]; k.GlobalUnlock.restype=wt.BOOL
ENUMPROC=ctypes.WINFUNCTYPE(wt.BOOL,wt.HWND,wt.LPARAM)

def windows():
    result=[]
    def visit(hwnd,lparam):
        p=wt.DWORD(); u.GetWindowThreadProcessId(hwnd,ctypes.byref(p))
        if p.value and u.IsWindowVisible(hwnd):
            n=u.GetWindowTextLengthW(hwnd)
            if n:
                b=ctypes.create_unicode_buffer(n+1); u.GetWindowTextW(hwnd,b,n+1)
                if 'Counter-Strike 2' in b.value or '反恐精英' in b.value:
                    result.append({'hwnd':int(hwnd),'pid':p.value,'title':b.value})
        return True
    u.EnumWindows(ENUMPROC(visit),0); return result
class Bridge:
    def __init__(self,hwnd=None):
        ws=windows()
        if not ws: raise RuntimeError('CS2 window not found')
        self.hwnd=int(hwnd or ws[0]['hwnd'])
    def send(self,vk,down):
        sc=u.MapVirtualKeyW(vk,0)&0xff
        lp=(1|(sc<<16)) if down else (1|(sc<<16)|(1<<30)|(1<<31))
        if not u.PostMessageW(self.hwnd,0x100 if down else 0x101,vk,lp): raise RuntimeError('PostMessage failed')
    def press(self,vk):
        self.send(vk,True); time.sleep(.025); self.send(vk,False); time.sleep(.02)
    def focus(self):
        """Bring the configured game window to the real foreground before posted input.

        Source 2 ignores posted console keystrokes when DSH's GUI owns the foreground.
        A plain SetForegroundWindow works in normal use; attach-input is a fallback.
        Never inject into an unverified window: fail closed with an actionable error.
        """
        if int(u.GetForegroundWindow() or 0)==self.hwnd: return
        if u.IsIconic(self.hwnd): u.ShowWindow(self.hwnd,9)
        u.SetForegroundWindow(self.hwnd); time.sleep(.2)
        if int(u.GetForegroundWindow() or 0)!=self.hwnd:
            fg=int(u.GetForegroundWindow() or 0); cur=k.GetCurrentThreadId()
            ft=u.GetWindowThreadProcessId(fg,None) if fg else 0
            attached=False
            if ft:
                attached=bool(u.AttachThreadInput(cur,ft,True))
            try:
                u.ShowWindow(self.hwnd,9); u.BringWindowToTop(self.hwnd); u.SetForegroundWindow(self.hwnd)
            finally:
                if attached: u.AttachThreadInput(cur,ft,False)
            time.sleep(.25)
        if int(u.GetForegroundWindow() or 0)!=self.hwnd:
            raise RuntimeError('无法把 CS2 切到前台。请先退出全屏游戏/弹窗遮挡，并保持桌面已解锁后重试。')
    def toggle(self):
        self.focus()
        self.send(0xC0,True); time.sleep(.04); self.send(0xC0,False); time.sleep(.35)
    @staticmethod
    def _clipboard_open():
        for _ in range(30):
            if u.OpenClipboard(None): return
            time.sleep(.03)
        raise RuntimeError('Cannot open clipboard')
    def _get_clip(self):
        self._clipboard_open()
        try:
            if not u.IsClipboardFormatAvailable(13): return None
            h=u.GetClipboardData(13)
            if not h: return None
            p=k.GlobalLock(h)
            try: return ctypes.wstring_at(p)
            finally: k.GlobalUnlock(h)
        finally: u.CloseClipboard()
    def _set_clip(self,s):
        data=ctypes.create_unicode_buffer(s or '')
        self._clipboard_open()
        try:
            if not u.EmptyClipboard(): raise RuntimeError('EmptyClipboard failed')
            if s is None: return
            h=k.GlobalAlloc(2,len(data)*ctypes.sizeof(ctypes.c_wchar))
            if not h: raise RuntimeError('GlobalAlloc failed')
            p=k.GlobalLock(h)
            if not p: raise RuntimeError('GlobalLock failed')
            ctypes.memmove(p,data,len(data)*ctypes.sizeof(ctypes.c_wchar)); k.GlobalUnlock(h)
            if not u.SetClipboardData(13,h): raise RuntimeError('SetClipboardData failed')
        finally: u.CloseClipboard()
    def text(self,s):
        """Paste one console line via the clipboard, then restore prior Unicode text."""
        old=None
        try:
            old=self._get_clip(); self._set_clip(s)
            self.send(0x11,True); time.sleep(.03); self.send(0x56,True); time.sleep(.03); self.send(0x56,False); time.sleep(.03); self.send(0x11,False); time.sleep(.45)
        finally:
            try: self._set_clip(old)
            except Exception: pass
    def command(self,s,toggle=False):
        self.focus()
        if toggle: self.toggle()
        # CS2's console processes pasted text asynchronously. Give it a generous window
        # before submitting; otherwise a following toggle can close the console while
        # the command is still sitting visibly typed in the input box.
        self.text(s); time.sleep(.35); self.press(0x0D); time.sleep(.40)
if __name__=='__main__':
    ap=argparse.ArgumentParser(); ap.add_argument('action',choices=['find','send','toggle','enter','escape']); ap.add_argument('text',nargs='?',default=''); ap.add_argument('--toggle',action='store_true'); ap.add_argument('--hwnd',type=int); a=ap.parse_args()
    if a.action=='find': print(json.dumps(windows(),ensure_ascii=False)); sys.exit(0)
    if a.action=='toggle': Bridge(a.hwnd).toggle(); print('toggled'); sys.exit(0)
    if a.action=='enter':
        b=Bridge(a.hwnd); b.focus(); b.press(0x0D); print('entered'); sys.exit(0)
    if a.action=='escape':
        b=Bridge(a.hwnd); b.focus(); b.press(0x1B); print('escaped'); sys.exit(0)
    Bridge(a.hwnd).command(a.text,a.toggle); print('sent')
