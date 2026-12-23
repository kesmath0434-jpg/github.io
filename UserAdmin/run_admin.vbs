Set FSO = CreateObject("Scripting.FileSystemObject")
Set WshShell = CreateObject("WScript.Shell")

scriptDir = FSO.GetParentFolderName(WScript.ScriptFullName)
psScript = FSO.BuildPath(scriptDir, "UserAdmin.ps1")

' Launch PowerShell hiddenly with explicit quoted path.
WshShell.Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & psScript & """", 0

Set WshShell = Nothing
Set FSO = Nothing
