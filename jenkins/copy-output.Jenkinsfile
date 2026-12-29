// Sample pipeline for widget 3: downloads the GitHub Actions output and copies it to the destination path.
pipeline {
  agent any
  parameters {
    string(name: 'SOURCE_URL', description: 'Output link')
    string(name: 'DEST_PATH', description: 'Destination path')
  }
  stages {
    stage('Validate') {
      steps {
        script {
          if (!params.SOURCE_URL?.trim() || !params.DEST_PATH?.trim()) error 'SOURCE_URL or DEST_PATH is missing'
        }
      }
    }
    // Single quotes: the shell reads the environment variables, so parameters cannot inject commands.
    // If Azure Blob does not allow direct downloads, replace curl with az storage blob download.
    stage('Download') {
      steps { sh 'mkdir -p out && url="${SOURCE_URL%%[?]*}" && curl -fsSL -o "out/${url##*/}" "$SOURCE_URL"' }
    }
    stage('Copy') { steps { sh 'mkdir -p -- "$DEST_PATH" && cp -- out/* "$DEST_PATH/"' } }
    stage('Verify') { steps { sh 'for f in out/*; do cmp -- "$f" "$DEST_PATH/${f##*/}"; done' } }
  }
  post { always { deleteDir() } }
}
