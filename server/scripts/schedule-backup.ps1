# Creates a Windows scheduled task that backs up the DHARA database every day.
# Run once:     powershell -ExecutionPolicy Bypass -File server\scripts\schedule-backup.ps1
# Other time:   add  -At 21:00
# Turn it off:  add  -Remove
param(
  [string]$At = '13:00',
  [switch]$Remove
)
$ErrorActionPreference = 'Stop'
$name = 'DHARA database backup'

if ($Remove) {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false
  Write-Host "Removed the task '$name'. Existing backup files were not deleted."
  return
}

$server = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node).Source
$action = New-ScheduledTaskAction -Execute $node -Argument 'src\backup.js' -WorkingDirectory $server
$trigger = New-ScheduledTaskTrigger -Daily -At $At
# StartWhenAvailable: if the computer was off at that time, run when it is next on.
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Write-Host "Scheduled '$name' daily at $At. Results are written to backup.log in the backup folder."
