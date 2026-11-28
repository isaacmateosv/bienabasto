; Instalador de la bandeja de Windows (Inno Setup 6).
;   iscc /DAppVersion=1.2.3 /DArch=x64 installer.iss
; Instala por usuario (sin permisos de administrador) en %LOCALAPPDATA%\Programs\BienAbasto.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef Arch
  #define Arch "x64"
#endif

[Setup]
AppId={{6E4C1B0A-3F7D-4C52-9B1E-7A2D9C5F8E11}
AppName=BienAbasto
AppVersion={#AppVersion}
AppVerName=BienAbasto {#AppVersion}
AppPublisher=BienAbasto
DefaultDirName={localappdata}\Programs\BienAbasto
DefaultGroupName=BienAbasto
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=dist
OutputBaseFilename=BienAbasto-Windows-{#Arch}-Setup
SetupIconFile=BienAbastoTray\app.ico
UninstallDisplayIcon={app}\BienAbasto.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
#if Arch == "arm64"
ArchitecturesAllowed=arm64
ArchitecturesInstallIn64BitMode=arm64
#else
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
#endif

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "autostart"; Description: "Iniciar BienAbasto con Windows"; GroupDescription: "Opciones:"

[Files]
Source: "publish\{#Arch}\BienAbasto.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\BienAbasto"; Filename: "{app}\BienAbasto.exe"

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "BienAbasto"; \
  ValueData: """{app}\BienAbasto.exe"""; Tasks: autostart; Flags: uninsdeletevalue
; Por si se activó desde la app
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueName: "BienAbasto"; Flags: uninsdeletevalue dontcreatekey

[Run]
Filename: "{app}\BienAbasto.exe"; Description: "Abrir BienAbasto"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM BienAbasto.exe"; Flags: runhidden; RunOnceId: "KillTray"

[UninstallDelete]
Type: filesandordirs; Name: "{userappdata}\BienAbasto"
