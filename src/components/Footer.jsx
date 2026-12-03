const Footer = () => {
  return (
    <footer className='bg-slate-800 text-white flex flex-col justify-center items-center py-2'>
      <div className="logo font-bold text-2xl">
        <span className='text-indigo-400'>&lt;</span>
        PassOP
        <span className='text-indigo-400'>/&gt;</span>
      </div>
      <div className='flex p-2'>
        Created with <img className='w-7 mx-1' src="/icons/heart.png" alt="love" /> by Prem
      </div>
    </footer>
  )
}

export default Footer
