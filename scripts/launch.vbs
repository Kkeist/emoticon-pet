' Silent launcher for emoticon pet (no console window flash)
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
projectDir = fso.GetParentFolderName(scriptDir)
electronExe = projectDir & "\node_modules\electron\dist\electron.exe"

If Not fso.FileExists(electronExe) Then
  MsgBox "Electron runtime not found. Please run start.bat first.", 16, "emoticon pet"
  WScript.Quit 1
End If

extraArgs = ""
For i = 0 To WScript.Arguments.Count - 1
  extraArgs = extraArgs & " """ & WScript.Arguments(i) & """"
Next

cmd = """" & electronExe & """ """ & projectDir & """" & extraArgs
sh.CurrentDirectory = projectDir
sh.Run cmd, 0, False
