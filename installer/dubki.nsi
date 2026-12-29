; The Windows installer. Made by build.py, which fills in NAME, VERSION, STAGE, OUT and SIZE.
; It installs for one person, so Windows never asks for an administrator.
Unicode true
!include MUI2.nsh
!include FileFunc.nsh

Name "${NAME}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\${NAME}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "${NAME} ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "${NAME}"
VIAddVersionKey FileDescription "${NAME} Setup"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey LegalCopyright "MIT licence"

!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${NAME}"
!define HOME "$LOCALAPPDATA\${NAME}" ; the library and the AI. The same folder as HOME in engine/library.py
!define APP '"$INSTDIR\laptop-app\maachis.pyw"'

!define MUI_ICON "${STAGE}\laptop-app\dubki.ico"
!define MUI_UNICON "${STAGE}\laptop-app\dubki.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${ART}\side.bmp" ; our own diver, from art.js
!define MUI_WELCOMEPAGE_TITLE "Find any reel you saved"
!define MUI_WELCOMEPAGE_TEXT "This puts ${NAME} on your PC.$\r$\n$\r$\nYou can search by caption right away. The AI that watches your reels is a separate, big download, and only if you ask for it.$\r$\n$\r$\nYour reels stay on this PC.$\r$\n$\r$\n${NAME} is free. With the AI, it is for noncommercial use only."
!define MUI_FINISHPAGE_TITLE "${NAME} is ready"
!define MUI_FINISHPAGE_TEXT "You find it in the Start menu."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION open
!define MUI_FINISHPAGE_RUN_TEXT "Open ${NAME} now"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE English

Function open
  SetOutPath "$INSTDIR\laptop-app"
  Exec '"$INSTDIR\python\pythonw.exe" ${APP}'
FunctionEnd

; Windows does not let anyone write to a program that is running. Trying it changes nothing,
; and shows whether Dubki is open before anything is touched.
!macro clear un
Function ${un}clear
  again:
  ClearErrors
  IfFileExists "$INSTDIR\python\pythonw.exe" 0 closed
  FileOpen $0 "$INSTDIR\python\pythonw.exe" a
  FileClose $0
  FileOpen $0 "$INSTDIR\python\python.exe" a
  FileClose $0
  IfErrors 0 closed
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${NAME} is open. Close it, wait a moment, then press Retry." /SD IDCANCEL IDRETRY again
    SetErrorLevel 2
    Abort "${NAME} is open."
  closed:
  ; Only what the installer put there, by name, never the whole folder.
  RMDir /r "$INSTDIR\python"
  RMDir /r "$INSTDIR\engine"
  RMDir /r "$INSTDIR\laptop-app"
FunctionEnd
!macroend
!insertmacro clear ""
!insertmacro clear "un."

Section
  Call clear
  SetOutPath "$INSTDIR"
  File /r "${STAGE}\*"
  WriteUninstaller "$INSTDIR\uninstall.exe"

  SetOutPath "$INSTDIR\laptop-app" ; the folder a shortcut starts in
  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\python\pythonw.exe" '${APP}' "$INSTDIR\laptop-app\dubki.ico" 0 SW_SHOWNORMAL "" "Find any reel you saved"
  IfFileExists "$DESKTOP\${NAME}.lnk" had ; somebody's own shortcut is left as it is
    CreateShortcut "$DESKTOP\${NAME}.lnk" "$INSTDIR\python\pythonw.exe" '${APP}' "$INSTDIR\laptop-app\dubki.ico" 0 SW_SHOWNORMAL "" "Find any reel you saved"
    WriteRegStr HKCU "${KEY}" "Desktop" "yes"
  had:

  WriteRegStr HKCU "${KEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\laptop-app\dubki.ico"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" ${SIZE}
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
SectionEnd

Section Uninstall
  Call un.clear
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\NOTICE.md"
  Delete "$INSTDIR\requirements.txt"
  Delete "$INSTDIR\installed.txt"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\${NAME}.lnk"
  ReadRegStr $0 HKCU "${KEY}" "Desktop"
  StrCmp $0 "yes" 0 +2
    Delete "$DESKTOP\${NAME}.lnk"
  DeleteRegKey HKCU "${KEY}"

  ; The AI can be downloaded again. The library cannot, so it goes only when asked.
  RMDir /r "${HOME}\.venv"
  RMDir /r "${HOME}\hikidashi"
  RMDir /r "${HOME}\tools"
  RMDir /r "${HOME}\data\models"
  RMDir /r "${HOME}\window-data"
  IfFileExists "${HOME}\data\maachis.db" 0 empty
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Delete your library too, with every card in it?$\r$\n$\r$\nPress No to keep it for the next time you install ${NAME}." /SD IDNO IDNO keep
    RMDir /r "${HOME}\data"
    nsExec::Exec 'cmdkey /delete:"Dubki AI key (${HOME}\data)"'  ; an online AI's key, if there was one
  empty:
  RMDir "${HOME}\data"
  RMDir "${HOME}"
  keep:
SectionEnd
