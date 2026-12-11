!macro NSIS_HOOK_PREINSTALL
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /T /IM formchem-engine.exe'
  Pop $0
  Sleep 800
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /T /IM formchem-engine.exe'
  Pop $0
  Sleep 800
!macroend

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr SHCTX "Software\Classes\FormChem Document\DefaultIcon" "" "$\"$INSTDIR\icons\fchem.ico$\""
  WriteRegStr SHCTX "Software\Classes\FormChem Database\DefaultIcon" "" "$\"$INSTDIR\icons\fcdb.ico$\""
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
