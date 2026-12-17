# Fixed local bridge. User text is JSON data, never PowerShell source.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$payload = ConvertFrom-Json -InputObject $env:CORTEX_SPEECH_INPUT
$engine = $null
$speaker = $null
$stream = $null
try {
  Add-Type -AssemblyName System.Speech
  if ($payload.mode -eq 'speak' -or $payload.mode -eq 'probe') {
    $speaker = [System.Speech.Synthesis.SpeechSynthesizer]::new()
    if ($payload.mode -eq 'probe') {
      $stream = [IO.MemoryStream]::new()
      $speaker.SetOutputToWaveStream($stream)
      $speaker.Speak('Show my tasks')
      $speaker.SetOutputToNull()
      $cultures = @([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | ForEach-Object {$_.Culture.Name})
      @{bytes=$stream.Length; cultures=$cultures} | ConvertTo-Json -Compress
    } else {
      $speaker.SetOutputToDefaultAudioDevice()
      $speaker.Speak([string]$payload.text)
      @{ok=$true} | ConvertTo-Json -Compress
    }
  } elseif ($payload.mode -eq 'listen') {
    $all = @([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object {$_.Culture.TwoLetterISOLanguageName -eq 'en'})
    if (!$all.Count) { throw 'NoEnglish' }
    $selected = $all | Where-Object {$_.Culture.Name -eq [Globalization.CultureInfo]::CurrentCulture.Name} | Select-Object -First 1
    if (!$selected) { $selected = $all[0] }
    $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($selected)
    $options = [System.Speech.Recognition.Choices]::new()
    $options.Add([string[]]$payload.phrases)
    $builder = [System.Speech.Recognition.GrammarBuilder]::new()
    $builder.Culture = $selected.Culture
    $builder.Append($options)
    $engine.LoadGrammar([System.Speech.Recognition.Grammar]::new($builder))
    $dictation = $true
    try { $engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new()) }
    catch { $dictation = $false }
    $engine.SetInputToDefaultAudioDevice()
    [Console]::WriteLine('READY')
    $result = $engine.Recognize([TimeSpan]::FromSeconds(9))
    if (!$result) { throw 'Silence' }
    @{text=$result.Text;confidence=$result.Confidence;language=$selected.Culture.Name;dictation=$dictation} | ConvertTo-Json -Compress
  }
} catch {
  $message = switch ($_.Exception.Message) {
    'NoEnglish' {'Install an English speech recognition pack in Windows language settings, then restart Cortex.'}
    'Silence' {'No speech detected. Check the default microphone and try again.'}
    default {
      if ($payload.mode -eq 'listen') {'Windows speech is unavailable. Check your English speech pack, default microphone and desktop microphone permissions.'}
      else {'Windows could not speak. Check the installed voice and default audio device.'}
    }
  }
  @{error=$message} | ConvertTo-Json -Compress
} finally {
  if ($engine) { $engine.Dispose() }
  if ($speaker) { $speaker.Dispose() }
  if ($stream) { $stream.Dispose() }
}
