Set WshShell = CreateObject("WScript.Shell")
' Launch PowerShell hiddenly. Bypass policy and run the script.
WshShell.Run "powershell.exe -WindowStyle Hidden -ExecutionPolicy Bypass -File UserAdmin.ps1", 0
Set WshShell = Nothing
