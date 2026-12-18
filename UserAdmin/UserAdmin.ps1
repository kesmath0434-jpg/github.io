Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

# --- Config ---
$authFilePath = Join-Path $PSScriptRoot "..\auth.js"

# --- Functions ---
function Get-SHA256Hash($val) {
    if ([string]::IsNullOrEmpty($val)) { return "" }
    $sha256 = [System.Security.Cryptography.SHA256]::Create()
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($val)
    $hashBytes = $sha256.ComputeHash($bytes)
    $sb = New-Object System.Text.StringBuilder
    foreach ($b in $hashBytes) { $null = $sb.Append($b.ToString("x2")) }
    return $sb.ToString()
}

function Load-Users {
    # Initialize as a List to avoid "Add" method errors
    $userList = New-Object System.Collections.Generic.List[PSObject]
    if (-not (Test-Path $authFilePath)) { return $userList }

    try {
        $content = Get-Content $authFilePath -Raw
        # Regex to find: { "id": "...", "passwordHash": "..." }
        $pattern = '(?s)\{\s*"id":\s*"(.*?)",\s*"passwordHash":\s*"(.*?)"\s*\}'
        $matches = [regex]::Matches($content, $pattern)
        foreach ($m in $matches) {
            $userList.Add([PSCustomObject]@{
                    id           = $m.Groups[1].Value
                    passwordHash = $m.Groups[2].Value
                })
        }
    }
    catch {
        [System.Windows.Forms.MessageBox]::Show("Load error: " + $_.Exception.Message)
    }
    # Return with comma to prevent PowerShell from unrolling the collection
    return , $userList
}

function Save-Users($userList) {
    if (-not (Test-Path $authFilePath)) { return }
    try {
        $content = Get-Content $authFilePath -Raw
        $userStrings = @()
        foreach ($u in $userList) {
            $s = "        {`n            `"id`": `"$($u.id)`",`n            `"passwordHash`": `"$($u.passwordHash)`"`n        }"
            $userStrings += $s
        }
        $newBlock = "USERS: [`n" + ($userStrings -join ",`n") + "`n    ],"
        $newContent = [regex]::Replace($content, '(?s)USERS:\s*\[.*?\],', $newBlock)
        [System.IO.File]::WriteAllText($authFilePath, $newContent, (New-Object System.Text.UTF8Encoding $false))
    }
    catch {
        [System.Windows.Forms.MessageBox]::Show("Save error: " + $_.Exception.Message)
    }
}

# --- GUI ---
try {
    $form = New-Object Windows.Forms.Form
    $form.Text = "Portal User Admin"
    $form.Size = New-Object Drawing.Size(460, 480)
    $form.StartPosition = "CenterScreen"
    $form.FormBorderStyle = "FixedDialog"
    $form.Font = New-Object Drawing.Font("MS UI Gothic", 9)

    $listBox = New-Object Windows.Forms.ListBox
    $listBox.Location = New-Object Drawing.Point(20, 50)
    $listBox.Size = New-Object Drawing.Size(150, 300)
    $form.Controls.Add($listBox)

    $txtId = New-Object Windows.Forms.TextBox
    $txtId.Location = New-Object Drawing.Point(190, 75)
    $txtId.Size = New-Object Drawing.Size(220, 25)
    $form.Controls.Add($txtId)

    $txtPw = New-Object Windows.Forms.TextBox
    $txtPw.Location = New-Object Drawing.Point(190, 155)
    $txtPw.Size = New-Object Drawing.Size(220, 25)
    $txtPw.PasswordChar = "*"
    $form.Controls.Add($txtPw)

    # Force script:users to be a List
    $script:users = Load-Users

    function RefreshList {
        $listBox.Items.Clear()
        foreach ($u in $script:users) { $null = $listBox.Items.Add($u.id) }
        $txtId.Text = ""
        $txtPw.Text = ""
    }

    $listBox.Add_SelectedIndexChanged({
            if ($listBox.SelectedIndex -ge 0) {
                $selectedId = $listBox.SelectedItem
                foreach ($u in $script:users) {
                    if ($u.id -eq $selectedId) {
                        $txtId.Text = $u.id
                        break
                    }
                }
            }
        })

    $btnAdd = New-Object Windows.Forms.Button
    $btnAdd.Text = "Add / Update"
    $btnAdd.Location = New-Object Drawing.Point(190, 190)
    $btnAdd.Size = New-Object Drawing.Size(100, 35)
    $btnAdd.Add_Click({
            try {
                if ([string]::IsNullOrWhiteSpace($txtId.Text)) { return }

                $existing = $null
                foreach ($u in $script:users) {
                    if ($u.id -eq $txtId.Text) {
                        $existing = $u
                        break
                    }
                }

                if ($null -ne $existing) {
                    if ($txtPw.Text) {
                        $existing.passwordHash = Get-SHA256Hash $txtPw.Text
                        [System.Windows.Forms.MessageBox]::Show("Password updated in memory.")
                    }
                }
                else {
                    if (-not $txtPw.Text) {
                        [System.Windows.Forms.MessageBox]::Show("Password required for new user.")
                        return
                    }
                    $h = Get-SHA256Hash $txtPw.Text
                    $null = $script:users.Add([PSCustomObject]@{ id = $txtId.Text; passwordHash = $h })
                }
                RefreshList
            }
            catch {
                [System.Windows.Forms.MessageBox]::Show("Action error: " + $_.Exception.Message)
            }
        })
    $form.Controls.Add($btnAdd)

    $btnDel = New-Object Windows.Forms.Button
    $btnDel.Text = "Delete"
    $btnDel.Location = New-Object Drawing.Point(310, 190)
    $btnDel.Size = New-Object Drawing.Size(100, 35)
    $btnDel.Add_Click({
            if ($listBox.SelectedIndex -ge 0) {
                $sid = $listBox.SelectedItem
                $target = $null
                foreach ($u in $script:users) {
                    if ($u.id -eq $sid) {
                        $target = $u
                        break
                    }
                }
                if ($null -ne $target) {
                    [void]$script:users.Remove($target)
                    RefreshList
                }
            }
        })
    $form.Controls.Add($btnDel)

    $btnSave = New-Object Windows.Forms.Button
    $btnSave.Text = "SAVE TO AUTH.JS"
    $btnSave.Location = New-Object Drawing.Point(190, 315)
    $btnSave.Size = New-Object Drawing.Size(220, 50)
    $btnSave.BackColor = [Drawing.Color]::Blue
    $btnSave.ForeColor = [Drawing.Color]::White
    $btnSave.Font = New-Object Drawing.Font("Segoe UI", 10, [Drawing.FontStyle]::Bold)
    $btnSave.Add_Click({
            Save-Users $script:users
            [System.Windows.Forms.MessageBox]::Show("Saved successfully.")
        })
    $form.Controls.Add($btnSave)

    RefreshList
    $null = $form.ShowDialog()
}
catch {
    [System.Windows.Forms.MessageBox]::Show("Fatal Error: " + $_.Exception.Message)
}
