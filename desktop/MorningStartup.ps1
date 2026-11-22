param([Parameter(Mandatory=$true)][string]$Executable,[switch]$Disable)
$ErrorActionPreference='Stop'
$exe=[IO.Path]::GetFullPath($Executable)
if(-not $Disable -and -not (Test-Path -LiteralPath $exe)){throw 'Work Log executable not found'}
$service=New-Object -ComObject Schedule.Service
$service.Connect()
$folder=$service.GetFolder('\')
$user=[Security.Principal.WindowsIdentity]::GetCurrent().Name
$name='WorkLog-Morning-'+[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
if($Disable){try{$folder.DeleteTask($name,0)}catch{if($_.Exception.HResult -ne -2147024894){throw}};exit}
$task=$service.NewTask(0)
$task.RegistrationInfo.Description='Work Log morning brief at sign-in or workstation unlock, 05:00–12:00, once daily.'
$task.Principal.UserId=$user
$task.Principal.LogonType=3
$task.Principal.RunLevel=0
$task.Settings.Enabled=$true
$task.Settings.DisallowStartIfOnBatteries=$false
$task.Settings.StopIfGoingOnBatteries=$false
$task.Settings.ExecutionTimeLimit='PT0S'
$task.Settings.MultipleInstances=2
$logon=$task.Triggers.Create(9)
$logon.UserId=$user
$logon.Enabled=$true
$unlock=$task.Triggers.Create(11)
$unlock.UserId=$user
$unlock.StateChange=8
$unlock.Enabled=$true
$resume=$task.Triggers.Create(0)
$resume.Subscription='<QueryList><Query Id="0" Path="System"><Select Path="System">*[System[Provider[@Name="Microsoft-Windows-Power-Troubleshooter"] and EventID=1]]</Select></Query></QueryList>'
$resume.Enabled=$true
$action=$task.Actions.Create(0)
$action.Path=$exe
$action.Arguments='--morning'
$action.WorkingDirectory=[IO.Path]::GetDirectoryName($exe)
$null=$folder.RegisterTaskDefinition($name,$task,6,$user,$null,3)
Write-Output 'Registered Work Log sign-in and unlock morning brief.'
