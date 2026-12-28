; Windows installer for Gojo Motion. The app runs in its own window using the Edge engine built into Windows.
; Build from the project root: npm run desktop
; Once the app is hosted, build with -DAPP_URL=https://... so the installed app always opens the newest version.
Unicode true
!include "MUI2.nsh"
!include "WordFunc.nsh"
Name "Gojo Motion"
OutFile "..\dist\GojoMotion-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\GojoMotion"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "..\src\assets\icon.ico"
!define MUI_UNICON "..\src\assets\icon.ico"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION Launch
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
VIProductVersion "2.13.0.0"
VIAddVersionKey "ProductName" "Gojo Motion"
VIAddVersionKey "FileDescription" "Gojo Motion Setup"
VIAddVersionKey "FileVersion" "B2.13"
VIAddVersionKey "LegalCopyright" "Gojo Motion"

Var Browser
Var Args

Section "Install"
  ReadRegStr $Browser HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe" ""
  StrCmp $Browser "" 0 found
  ReadRegStr $Browser HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" ""
  StrCmp $Browser "" 0 found
  ReadRegStr $Browser HKCU "SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" ""
  StrCmp $Browser "" 0 found
  MessageBox MB_OK|MB_ICONSTOP "Gojo Motion needs Microsoft Edge or Google Chrome."
  Abort
found:
  SetOutPath "$INSTDIR"
  File "..\dist\GojoMotion.html"
  File /r "..\dist\ai"
  File /oname=gojo-gm.ico "..\src\assets\icon.ico"
!ifdef APP_URL
  StrCpy $Args '--app="${APP_URL}"'
!else
  ${WordReplace} "$INSTDIR\GojoMotion.html" "\" "/" "+" $0
  StrCpy $Args '--app="file:///$0"'
!endif
  CreateShortcut "$DESKTOP\Gojo Motion.lnk" "$Browser" '$Args' "$INSTDIR\gojo-gm.ico" 0
  CreateShortcut "$SMPROGRAMS\Gojo Motion.lnk" "$Browser" '$Args' "$INSTDIR\gojo-gm.ico" 0
  ; "Download" inside the app opens gojomotion-update:, which fetches the latest installer and runs it.
  ; The command is fixed: nothing from the link is passed to it.
  WriteRegStr HKCU "Software\Classes\gojomotion-update" "" "URL:Gojo Motion update"
  WriteRegStr HKCU "Software\Classes\gojomotion-update" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\gojomotion-update\shell\open\command" "" '"$SYSDIR\cmd.exe" /c title Updating Gojo Motion && echo Downloading the update... && "$SYSDIR\curl.exe" -fL -o "%TEMP%\GojoMotion-Update.exe" "https://github.com/gojomotion/Gojo-motion/releases/latest/download/GojoMotion-Setup.exe" && start "" "%TEMP%\GojoMotion-Update.exe" /S || (echo The update did not download. Check your internet and try again. && pause)'
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GojoMotion" "DisplayName" "Gojo Motion"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GojoMotion" "DisplayIcon" "$INSTDIR\gojo-gm.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GojoMotion" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

Function .onInstSuccess
  IfSilent 0 +2
  Call Launch
FunctionEnd

Function Launch
  ExecShell "" "$SMPROGRAMS\Gojo Motion.lnk"
FunctionEnd

Section "Uninstall"
  Delete "$DESKTOP\Gojo Motion.lnk"
  Delete "$SMPROGRAMS\Gojo Motion.lnk"
  Delete "$INSTDIR\GojoMotion.html"
  RMDir /r "$INSTDIR\ai"
  Delete "$INSTDIR\gojo-gm.ico"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Classes\gojomotion-update"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GojoMotion"
SectionEnd
