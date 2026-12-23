; Hooks into the installer Tauri generates (tauri.conf.json >
; bundle.windows.nsis.installerHooks). They run inside its Install and
; Uninstall sections, where LogicLib and ${MANUPRODUCTKEY} are available.

; ---------------------------------------------------------------------------
; "Send to > iLoathePDF" in Explorer's right-click menu.
;
; The shortcut starts the app with the selected files and no --action (the
; launch contract in src-tauri/src/launch.rs), so the app picks the tool.
;
; Limitation: SendTo is a per-user folder; Windows has no all-users SendTo.
; The install is perMachine and runs elevated, so the shortcut goes into the
; SendTo folder of the account the installer runs as. That is normally the
; person installing, but when a standard user installs with an administrator's
; password it lands in the administrator's profile, and other people on the
; computer never get it. Uninstalling removes it for the account running the
; uninstaller only.
;
; Updates, including the quiet ones the app starts itself, write it again:
; that is how people on an earlier version get it (and why a deleted one comes
; back). It never shows a prompt, so a quiet install stays unattended.
; ---------------------------------------------------------------------------

!macro ILP_INSTALL_SENDTO
  ; The template's SetContext points $APPDATA at the all-users folder for a
  ; perMachine install; SendTo lives in the user's own.
  SetShellVarContext current
  CreateDirectory "$APPDATA\Microsoft\Windows\SendTo"
  CreateShortCut "$APPDATA\Microsoft\Windows\SendTo\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe" "" "$INSTDIR\${MAINBINARYNAME}.exe" 0
  !if "${INSTALLMODE}" == "perMachine"
    SetShellVarContext all
  !endif
!macroend

!macro ILP_REMOVE_SENDTO
  ; Kept during an update, like the template's own shortcuts.
  ${If} $UpdateMode <> 1
    Push $0
    SetShellVarContext current
    ; Only remove our own shortcut, never someone's file of the same name.
    !insertmacro IsShortcutTarget "$APPDATA\Microsoft\Windows\SendTo\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $0
    ${If} $0 = 1
      Delete "$APPDATA\Microsoft\Windows\SendTo\${PRODUCTNAME}.lnk"
    ${EndIf}
    !if "${INSTALLMODE}" == "perMachine"
      SetShellVarContext all
    !endif
    Pop $0
  ${EndIf}
!macroend

; Explorer right-click submenu (context-menu.nsh, next to this file).
!include /CHARSET=UTF8 "${__FILEDIR__}\context-menu.nsh"

; ---------------------------------------------------------------------------
; An update copies the new files over the old ones and removes nothing, so
; whatever a version stops shipping would stay on disk for good. The engine
; would even load it: Python imports what it finds in its folder. Both folders
; hold only our own files, all of which are about to be copied again.
; ---------------------------------------------------------------------------

; Wait up to 10 seconds for a program of ours to let go of its file: the engine
; quits a moment after the app, and a Ghostscript job can outlive both. If it
; never does, stop here, with nothing changed. $R3 is the "please close it"
; message, left there by CheckIfAppIsRunning.
!macro _ILP_WAIT_UNTIL_FREE FILE
  ${If} ${FileExists} "${FILE}"
    ${For} $0 1 20
      ClearErrors
      FileOpen $1 "${FILE}" a  ; fails while the program runs; writes nothing
      ${IfNot} ${Errors}
        FileClose $1
        ${ExitFor}
      ${EndIf}
      Sleep 500
    ${Next}
    ${If} $0 > 20
      Abort $R3
    ${EndIf}
  ${EndIf}
!macroend

!macro ILP_REMOVE_OLD_FILES
  ; Never delete under a running app. The template makes this same check, but
  ; only after this hook.
  !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
  Push $0
  Push $1
  ; Both before deleting either: a half-removed app would not start.
  !insertmacro _ILP_WAIT_UNTIL_FREE "$INSTDIR\sidecar\iloathepdf-sidecar.exe"
  !insertmacro _ILP_WAIT_UNTIL_FREE "$INSTDIR\vendor\ghostscript\bin\gswin64c.exe"
  ${If} ${FileExists} "$INSTDIR\sidecar\iloathepdf-sidecar.exe"
    RMDir /r "$INSTDIR\sidecar"
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\vendor\ghostscript\bin\gswin64c.exe"
    RMDir /r "$INSTDIR\vendor\ghostscript"
  ${EndIf}
  ClearErrors
  Pop $1
  Pop $0
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro ILP_REMOVE_OLD_FILES
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Push $0

  ; Hand the language picked on the installer's first screen to the app.
  ; $LANGUAGE is a Windows language id (1033 English, 1081 Hindi, ...). The
  ; app reads this file once at startup (src-tauri/src/locale.rs) and uses it
  ; until the user picks a language in Settings. Keep the file name in step
  ; with INSTALLER_LANGUAGE_FILE there.
  ClearErrors
  FileOpen $0 "$INSTDIR\installer-language" w
  ${IfNot} ${Errors}
    FileWrite $0 "$LANGUAGE"
    FileClose $0
  ${EndIf}

  ; Remember the choice where the language screen looks for it. Tauri's
  ; template reads this value but never writes it, so without this the
  ; language screen would come back on every update, including the
  ; background ones the app starts itself.
  WriteRegStr HKCU "${MANUPRODUCTKEY}" "Installer Language" "$LANGUAGE"

  Pop $0
  !insertmacro ILP_INSTALL_SENDTO

  !insertmacro ILP_INSTALL_CONTEXT_MENU
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Not one of the bundled files, so the uninstaller wouldn't know to remove
  ; it, and the install folder would be left behind.
  Delete "$INSTDIR\installer-language"
  !insertmacro ILP_REMOVE_SENDTO

  !insertmacro ILP_REMOVE_CONTEXT_MENU
!macroend
