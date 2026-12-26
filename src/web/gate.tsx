export function LoginNeeded() {
  return (
    <main className="gate">
      <h1>Oturum açık değil</h1>
      <p>Panel yalnızca AI Office’in verdiği bağlantıyla açılır.</p>
      <ol>
        <li>AI Office’in çalıştığı pencereye geç.</li>
        <li>Enter tuşuna bas. Masaüstü kısayoluyla başlattıysan panel kendiliğinden açılır.</li>
        <li>Açılmazsa pencerede yazan bağlantıyı bu tarayıcıda aç. Her bağlantı bir kez çalışır.</li>
      </ol>
    </main>
  );
}
