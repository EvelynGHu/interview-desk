"""Run native folder selection on a separate GUI main thread."""
import tkinter
from tkinter import filedialog

if __name__ == "__main__":
    window = tkinter.Tk()
    window.withdraw()
    window.attributes("-topmost", True)
    try:
        print(filedialog.askdirectory(parent=window, title="选择网盘中的专用同步文件夹", mustexist=True) or "")
    finally:
        window.destroy()
